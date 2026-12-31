import type { HistoryEntry } from '../src/history.js'

import { flushPromises, openPage } from '@bwp91/plugin-ui-kit/testing'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { buildReport } from '../src/history.js'
import ui from './main.js'
import sample from './sample.js'

function open(data = {}) {
  return openPage(ui, {
    ...sample,
    ...data,
  }, 'ControlMySpa')
}

beforeEach(() => {
  vi.useFakeTimers({
    toFake: ['setInterval', 'clearInterval'],
  })
})
afterEach(() => {
  vi.useRealTimers()
  document.body.innerHTML = ''
})

describe('the settings', () => {
  it('stay as they were when a user looks around and saves', async () => {
    const { click, host } = await open()
    for (const tab of [
      'Dashboard',
      'My Devices',
      'Support',
      'Settings',
    ]) {
      await click(tab)
    }
    expect(host.save()).toEqual([
      { platform: 'ControlMySpa', ...sample.config },
    ])
  })

  it('get and lose a spa in options.devices', async () => {
    const { choose, click, host } = await open()
    await click('My Devices')
    await choose('Device', 'Swim Spa')
    await click('Add this device to the config')
    expect(host.save()[0].options).toEqual({
      ...sample.config.options,
      devices: [
        ...sample.config.options.devices,
        { spaId: 'spa002', configDeviceName: 'Swim Spa' },
      ],
    })
    await click('Remove all devices from the config')
    await click('Confirm: Remove all devices from the config')
    expect(host.save()[0].options).toEqual({ refreshRate: 120, temperatureScale: 'C' })
  })

  it('hide a spa with hide_device, and keep its other settings', async () => {
    const { click, host } = await open()
    await click('My Devices')
    await click('Hide this device from HomeKit')
    expect(host.save()[0].options.devices).toEqual([
      { ...sample.config.options.devices[0], hide_device: true },
    ])
  })
})

describe('the dashboard', () => {
  it('asks for the last day of the first spa, with the refresh rate from the settings', async () => {
    const getHistory = vi.fn(sample.requests.getHistory)
    const { choose, click } = await open({
      requests: { ...sample.requests, getHistory },
    })
    await click('Dashboard')
    const first = {
      hours: 24,
      refreshRate: 120,
      spaId: 'spa001',
      tzOffsetMinutes: -new Date().getTimezoneOffset(),
    }
    expect(getHistory).toHaveBeenLastCalledWith(first)
    await click('7 days')
    expect(getHistory).toHaveBeenLastCalledWith({ ...first, hours: 168 })
    await choose('Spa', 'Swim Spa')
    expect(getHistory).toHaveBeenLastCalledWith({ ...first, hours: 168, spaId: 'spa002' })
    expect(getHistory).toHaveBeenCalledTimes(3)
  })

  it('stays up to date only while it is open, and keeps the choice of the user', async () => {
    const getHistory = vi.fn(sample.requests.getHistory)
    const { click, page } = await open({
      requests: { ...sample.requests, getHistory },
    })
    await click('Dashboard')
    await click('30 days')
    getHistory.mockClear()
    vi.advanceTimersByTime(120e3)
    expect(getHistory).toHaveBeenCalledTimes(1)
    await click('Support')
    vi.advanceTimersByTime(600e3)
    expect(getHistory).toHaveBeenCalledTimes(1)
    await click('Dashboard')
    expect(getHistory.mock.lastCall![0].hours).toBe(720)
    expect(page.find('button[aria-pressed="true"]').text()).toBe('30 days')
  })

  it('shows the last numbers and all charts', async () => {
    const { click, page, text } = await open()
    await click('Dashboard')
    expect(page.findAll('.uk-tile').map(tile => tile.text())).toEqual([
      expect.stringMatching(/^37.5°C\s*Water now$/),
      expect.stringMatching(/^38.0°C\s*Set temperature$/),
      expect.stringMatching(/^400 W\s*Drawing now \(estimate\)$/),
      expect.stringMatching(/^20.4 kWh\s*Energy, last 24 hours \(estimate\)$/),
    ])
    expect(page.findAll('.uk-card h6').map(title => title.text())).toEqual([
      'Water temperature',
      'Estimated power',
      'Estimated energy per hour',
      'Activity',
      'On / off changes',
    ])
    // Two parts, as there were no readings for a while
    expect(page.find('.uk-chart path').attributes('d')!.match(/M/g)).toHaveLength(2)
    expect(text()).toContain('8 changes in the last 24 hours, newest first.')
    expect(text()).toContain('Off → On')
  })

  it('shows 25 changes first, and then all of them', async () => {
    const { click, page } = await open()
    await click('Dashboard')
    await click('30 days')
    expect(page.findAll('.uk-small-table tbody tr')).toHaveLength(25)
    await click('Show all 240')
    expect(page.findAll('.uk-small-table tbody tr')).toHaveLength(240)
  })

  it('draws what the plugin really recorded', async () => {
    const now = Date.now()
    const entries: HistoryEntry[] = [
      {
        t: now - 7200e3,
        temp: 100,
        set: 101,
        w: 3200,
      },
      { t: now - 7200e3, k: 'PUMP:0', v: 'OFF' },
      { t: now - 3600e3, k: 'PUMP:0', v: 'HIGH' },
      { t: now - 1800e3, k: 'PUMP:0', v: 'LOW' },
      {
        t: now - 60e3,
        temp: 101,
        set: 101,
        w: 500,
      },
    ]
    const { click, page, text } = await open({
      requests: {
        ...sample.requests,
        getHistory: ({ hours }: { hours: number }) => buildReport(entries, { hours, maxGapMs: 600e3, now }),
      },
    })
    await click('Dashboard')
    expect(text()).toMatch(/101°F\s*Water now/)
    expect(page.findAll('.uk-mark').map(bar => bar.attributes('aria-label')!.split(',')[0])).toEqual([
      expect.stringMatching(/ high$/),
      expect.stringMatching(/ low$/),
    ])
    expect(text()).toContain('High → Low')
  })

  it('says what to do when there is no history yet', async () => {
    const { click, text } = await open({
      requests: {
        getHistorySpas: () => [],
      },
    })
    await click('Dashboard')
    expect(text()).toContain('No history recorded yet.')
    const empty = await open({
      requests: {
        ...sample.requests,
        getHistory: ({ hours }: { hours: number }) => buildReport([], { hours, maxGapMs: 1 }),
      },
    })
    await empty.click('Dashboard')
    expect(empty.text()).toContain('No history recorded for this spa yet.')
  })

  it('tells the user when the history cannot be read, but not again at each update', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { click, host } = await open({
      requests: { getHistorySpas: sample.requests.getHistorySpas },
    })
    await click('Dashboard')
    expect(host.toasts).toHaveLength(1)
    expect(host.toasts[0]).toMatchObject({ title: 'Could not load the history', type: 'error' })
    vi.advanceTimersByTime(600e3)
    await flushPromises()
    expect(host.toasts).toHaveLength(1)
  })

  it('does not show a late answer over a newer choice', async () => {
    let answerDay: (report: unknown) => void
    const { click, page } = await open({
      requests: {
        ...sample.requests,
        getHistory: ({ hours }: { hours: number }) => hours === 24
          ? new Promise(resolve => answerDay = resolve)
          : sample.requests.getHistory({ hours }),
      },
    })
    await click('Dashboard')
    await click('7 days')
    answerDay!(sample.requests.getHistory({ hours: 24 }))
    await flushPromises()
    expect(page.text()).toContain('Estimated energy per day')
  })
})
