<script setup lang="ts">
/** What the spa did in the last day, week or month. The plugin's own server.ts reads the history and makes the report. */
import type { StatTile, TimelineLane } from '@bwp91/plugin-ui-kit'

import type { HistoryReport } from '../src/history.js'

import {
  BarChart,
  ButtonChoice,
  ChartCard,
  formatDuration,
  formatNumber,
  formatWhen,
  LineChart,
  readConfig,
  request,
  SelectBox,
  showError,
  StatTiles,
  TimelineChart,
  withSpinner,
} from '@bwp91/plugin-ui-kit'
import { computed, onBeforeUnmount, ref, watch } from 'vue'

const props = defineProps<{ active: boolean }>()

const BLUE = 'var(--uk-series-1)'
const LIGHT_BLUE = 'var(--uk-series-1-soft)'
const ORANGE = 'var(--uk-series-2)'
const FIRST_CHANGES = 25

const ranges = [
  { name: 'last 24 hours', text: '24 hours', value: 24 },
  { name: 'last 7 days', text: '7 days', value: 168 },
  { name: 'last 30 days', text: '30 days', value: 720 },
]

const temperatureLines = [
  { key: 'temp', color: BLUE, label: 'Water' },
  {
    key: 'set',
    color: ORANGE,
    dashed: true,
    label: 'Set temperature',
  },
]

const stateNames: Record<string, string> = {
  HIGH: 'High',
  LOW: 'Low',
  MED: 'Medium',
  OFF: 'Off',
  ON: 'On',
}

const spas = ref<{ id: string, name: string }[]>()
const spaId = ref<string>()
const hours = ref(24)
const report = ref<HistoryReport>()
const isLoading = ref(false)
const showAll = ref(false)

let refreshRate = 60
let timer: ReturnType<typeof setInterval> | undefined
let lastLoad = 0

const spaOptions = computed(() => (spas.value ?? []).map(spa => ({ text: spa.name, value: spa.id })))
const rangeName = computed(() => ranges.find(range => range.value === hours.value)!.name)
const unit = computed(() => `°${report.value?.unit}`)

const emptyText = computed(() => {
  if (spas.value?.length === 0) {
    return 'No history recorded yet. After installing this version, restart Homebridge - the plugin then saves a reading at every refresh. Make sure Record History is on under Advanced Settings.'
  }
  return report.value?.empty
    ? 'No history recorded for this spa yet. The plugin saves a reading at every refresh, so check back in a few minutes. If nothing appears, make sure Record History is on under Advanced Settings, and restart Homebridge after installing this version.'
    : ''
})

const updated = computed(() => {
  const time = report.value?.latest?.t
  if (!time) {
    return ''
  }
  const isOld = Date.now() - time > 15 * 60e3
  return `${isOld
    ? 'Last reading'
    : 'Updated'} ${formatWhen(time)}`
})

const tiles = computed<StatTile[]>(() => {
  const { latest, totalKWh } = report.value!
  const degrees = (value: number | null | undefined) => value == null
    ? '–'
    : formatNumber(value, report.value!.unit === 'C'
      ? 1
      : 0) + unit.value
  return [
    {
      label: latest?.offline ? 'Water (spa offline)' : 'Water now',
      value: degrees(latest?.temp),
    },
    {
      label: 'Set temperature',
      value: degrees(latest?.set),
    },
    {
      label: 'Drawing now (estimate)',
      value: latest?.w == null
        ? '–'
        : `${formatNumber(latest.w)} W`,
    },
    { label: `Energy, ${rangeName.value} (estimate)`, value: `${formatNumber(totalKWh, totalKWh < 100
      ? 1
      : 0)} kWh` },
  ]
})

const powerLines = computed(() => [
  {
    key: 'w',
    color: BLUE,
    label: hours.value <= 24
      ? 'estimated'
      : 'average, estimated',
  },
])

const energyBars = computed(() => report.value!.energy.map(({ kWh, t }) => ({ t, value: kWh })))

const lanes = computed<TimelineLane[]>(() => report.value!.lanes.map(lane => ({
  bars: lane.segments.map(({ from, to, v }) => ({
    color: v === 'LOW'
      ? LIGHT_BLUE
      : BLUE,
    from,
    label: `${lane.label} ${stateName(v).toLowerCase()}`,
    to,
  })),
  label: lane.label,
  title: `${lane.label}: ran ${formatDuration(lane.onMs)} in this period`,
})))

const changes = computed(() => showAll.value
  ? report.value!.changes
  : report.value!.changes.slice(0, FIRST_CHANGES))

const changesText = computed(() => {
  const count = report.value!.changes.length
  return count
    ? `${count} change${count === 1
      ? ''
      : 's'} in the ${rangeName.value}, newest first.`
    : `No changes in the ${rangeName.value}.`
})

function stateName(state: string): string {
  return stateNames[state] ?? state.charAt(0) + state.slice(1).toLowerCase()
}

function powerAxis(watts: number): string {
  return watts >= 1000
    ? `${formatNumber(watts / 1000, watts % 1000
      ? 1
      : 0)} kW`
    : `${formatNumber(watts)} W`
}

/** `quiet` is for the updates while the tab is open: a message each minute helps nobody. */
async function load(quiet = false): Promise<void> {
  if (!spaId.value) {
    return
  }
  const thisLoad = ++lastLoad
  isLoading.value = true
  try {
    const answer = await request<HistoryReport>('getHistory', {
      hours: hours.value,
      refreshRate,
      spaId: spaId.value,
      tzOffsetMinutes: -new Date().getTimezoneOffset(),
    })
    // An answer can come late, when the user has already chosen something else
    if (thisLoad === lastLoad) {
      report.value = answer
    }
  } catch (error) {
    if (!quiet) {
      showError(error, 'Could not load the history')
    }
  } finally {
    if (thisLoad === lastLoad) {
      isLoading.value = false
    }
  }
}

async function open(): Promise<void> {
  const config = await readConfig()
  refreshRate = config?.options?.refreshRate || 60
  spas.value = await request('getHistorySpas')
  if (!spas.value!.some(spa => spa.id === spaId.value)) {
    spaId.value = spas.value![0]?.id
  }
  await load()
  // The user can be on another tab by now
  if (props.active) {
    stop()
    timer = setInterval(load, Math.max(30, refreshRate) * 1000, true)
  }
}

function stop(): void {
  clearInterval(timer)
}

function choose(): void {
  showAll.value = false
  load()
}

watch(() => props.active, async (active) => {
  if (!active) {
    return stop()
  }
  try {
    await withSpinner(open)
  } catch (error) {
    showError(error)
  }
}, { immediate: true })

onBeforeUnmount(stop)
</script>

<template>
  <div>
    <div class="filters" role="group" aria-label="Dashboard filters">
      <SelectBox v-if="spaOptions.length > 1" v-model="spaId" label="Spa" :options="spaOptions" @change="choose" />
      <ButtonChoice v-model="hours" label="Time range" :options="ranges" @update:model-value="choose" />
      <span class="updated uk-muted">{{ updated }}</span>
    </div>

    <p v-if="emptyText" class="uk-muted">
      {{ emptyText }}
    </p>

    <div v-else-if="report" :class="{ loading: isLoading }">
      <StatTiles :tiles="tiles" />

      <ChartCard title="Water temperature" :legend="temperatureLines">
        <LineChart
          label="Water temperature chart"
          :points="report.points"
          :series="temperatureLines"
          :from="report.from"
          :to="report.to"
          :hours="hours"
          :min-span="report.unit === 'C' ? 4 : 8"
          :axis-text="value => `${formatNumber(value)}°`"
          :tip-text="value => formatNumber(value, 1) + unit"
        />
      </ChartCard>

      <ChartCard title="Estimated power" text="Watts, from which components were running and the wattages in Energy Estimate.">
        <LineChart
          area
          label="Estimated power chart"
          :points="report.points"
          :series="powerLines"
          :from="report.from"
          :to="report.to"
          :hours="hours"
          :min-span="1000"
          :axis-text="powerAxis"
          :tip-text="value => `${formatNumber(value)} W`"
        />
      </ChartCard>

      <ChartCard :title="`Estimated energy per ${report.bucket}`" :text="`kWh. ${formatNumber(report.totalKWh, 1)} kWh in the ${rangeName}.`">
        <BarChart :bars="energyBars" :bucket="report.bucket" :hours="hours" :tip-text="value => `${formatNumber(value, 2)} kWh`" />
      </ChartCard>

      <ChartCard title="Activity" :legend="[{ block: true, color: BLUE, label: 'On / high' }, { block: true, color: LIGHT_BLUE, label: 'Low' }]">
        <TimelineChart :lanes="lanes" :from="report.from" :to="report.to" :hours="hours" />
      </ChartCard>

      <ChartCard title="On / off changes" :text="changesText">
        <table class="uk-small-table">
          <thead>
            <tr>
              <th scope="col">
                Time
              </th>
              <th scope="col">
                Component
              </th>
              <th scope="col">
                Change
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(change, index) in changes" :key="index">
              <td>{{ formatWhen(change.t) }}</td>
              <td>{{ change.label }}</td>
              <td>{{ stateName(change.from) }} → {{ stateName(change.to) }}</td>
            </tr>
          </tbody>
        </table>
        <div v-if="changes.length < report.changes.length" class="text-center mt-2 mb-1">
          <button type="button" class="btn btn-sm btn-primary" @click="showAll = true">
            Show all {{ report.changes.length }}
          </button>
        </div>
      </ChartCard>
    </div>
  </div>
</template>

<style scoped>
.filters {
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 12px;
}

.filters .uk-select {
  max-width: 220px;
}

.updated {
  font-size: 0.8rem;
  margin-left: auto;
}

.loading {
  opacity: 0.6;
}
</style>
