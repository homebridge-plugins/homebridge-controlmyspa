import type { Sample } from '@bwp91/plugin-ui-kit/testing'

import type { HistoryReport } from '../src/history.js'

const HOUR = 3600e3
const jets = { from: 5 * HOUR, to: 5.5 * HOUR }

/** A made-up report: the water cools down slowly, the heater runs every six hours, and the jets run once. */
function makeReport(hours: number): HistoryReport {
  const to = Date.now()
  const from = to - hours * HOUR
  const step = hours * HOUR / 200
  const heater = Array.from({
    length: Math.floor(hours / 6),
  }, (_, i) => ({
    from: from + (i * 6 + 1) * HOUR,
    to: from + (i * 6 + 2) * HOUR,
    v: 'ON',
  }))
  const bucket = hours <= 48
    ? 'hour'
    : 'day'
  const size = bucket === 'hour'
    ? HOUR
    : 24 * HOUR
  return {
    bucket,
    changes: heater.flatMap(run => [
      {
        from: 'OFF',
        label: 'Heater',
        t: run.from,
        to: 'ON',
      },
      {
        from: 'ON',
        label: 'Heater',
        t: run.to,
        to: 'OFF',
      },
    ]).reverse(),
    empty: false,
    energy: Array.from({
      length: Math.round(hours * HOUR / size),
    }, (_, i) => ({ kWh: 0.4 + (i % 6 === 1
      ? 2.8
      : 0), t: from + i * size })),
    from,
    lanes: [
      {
        key: 'HEATER:',
        label: 'Heater',
        onMs: heater.length * HOUR,
        segments: heater,
      },
      {
        key: 'PUMP:0',
        label: 'Jets 1',
        onMs: jets.to - jets.from,
        segments: [
          { from: from + jets.from, to: from + 5.2 * HOUR, v: 'HIGH' },
          { from: from + 5.2 * HOUR, to: from + jets.to, v: 'LOW' },
        ],
      },
    ],
    latest: {
      offline: false,
      set: 38,
      t: to - 60e3,
      temp: 37.5,
      w: 400,
    },
    points: Array.from({ length: 200 }, (_, i) => {
      const t = from + i * step
      const isHeating = heater.some(run => t >= run.from && t < run.to)
      // No readings for a short while, as when Homebridge was off
      return i > 150 && i < 158
        ? { set: null, t, temp: null, w: null }
        : {
            set: 38,
            t,
            temp: 37.5 + Math.sin(i / 12) / 2,
            w: isHeating ? 3200 : 400,
          }
    }),
    to,
    totalKWh: hours * 0.85,
    unit: 'C',
  }
}

/** Made-up data for the tests and for `npm run ui:preview`. */
export default {
  accessories: [
    {
      UUID: '1',
      context: {
        device: { _id: 'spa001', isDefault: true, serialNumber: 'CMS-1' },
      },
      displayName: 'Hot Tub',
    },
    {
      UUID: '2',
      context: {
        device: { _id: 'spa002', isDefault: false, serialNumber: 'CMS-2' },
      },
      displayName: 'Swim Spa',
    },
  ],
  config: {
    name: 'ControlMySpa',
    password: 'secret',
    username: 'me@example.com',
    options: {
      devices: [
        { spaId: 'spa001', configDeviceName: 'Hot Tub', showPanelLock: true },
      ],
      refreshRate: 120,
      temperatureScale: 'C',
    },
  },
  requests: {
    getHistory: ({ hours }) => makeReport(hours),
    getHistorySpas: () => [
      { id: 'spa001', name: 'Hot Tub' },
      { id: 'spa002', name: 'Swim Spa' },
    ],
  },
} satisfies Sample
