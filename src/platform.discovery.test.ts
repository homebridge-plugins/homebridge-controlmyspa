/**
 * What happens when the spa list cannot be fetched at startup.
 *
 * It used to be asked for once. After a power cut Homebridge is often up before
 * the internet is, so that one request failed and the spa stayed dead until
 * somebody restarted Homebridge.
 */
import type { API, Logging } from 'homebridge'

import type { CmsDashboard, CmsSpaSummary } from './settings.js'

import * as hap from '@homebridge/hap-nodejs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ControlMySpaClient } from './controlmyspa.js'
import { ControlMySpaPlatform } from './platform.js'

const SPA: CmsSpaSummary = { _id: 'spa123', alias: 'Hot Tub' }
const DASHBOARD: CmsDashboard = {
  currentTemp: 100,
  desiredTemp: 102,
  heaterMode: 'READY',
  components: [],
}
const MINUTE = 60 * 1000

/** Homebridge's own accessory class is not exported, HAP's has the same service methods */
function makeAccessory(name: string, uuid: string): any {
  return Object.assign(new hap.Accessory(name, uuid), { context: {} })
}

function start() {
  const listeners: Record<string, () => unknown> = {}
  const registered: any[] = []
  const unregistered: any[] = []
  const api = {
    hap,
    on: (event: string, listener: () => unknown) => void (listeners[event] = listener),
    platformAccessory: class {
      constructor(name: string, uuid: string) {
        return makeAccessory(name, uuid)
      }
    },
    registerPlatformAccessories: (_plugin: string, _platform: string, accessories: any[]) => void registered.push(...accessories),
    unregisterPlatformAccessories: (_plugin: string, _platform: string, accessories: any[]) => void unregistered.push(...accessories),
    updatePlatformAccessories: () => {},
  } as unknown as API
  const log = {
    info: vi.fn(),
    success: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  }
  const platform = new ControlMySpaPlatform(log as unknown as Logging, {
    platform: 'ControlMySpa',
    name: 'ControlMySpa',
    credentials: { email: 'someone@example.com', password: 'secret' },
    options: { recordHistory: false },
  }, api)
  return {
    platform,
    log,
    registered,
    unregistered,
    launch: () => listeners.didFinishLaunching(),
    shutdown: () => listeners.shutdown(),
  }
}

let getSpas: ReturnType<typeof vi.spyOn<ControlMySpaClient, 'getSpas'>>
let getDashboard: ReturnType<typeof vi.spyOn<ControlMySpaClient, 'getDashboard'>>

beforeEach(() => {
  vi.useFakeTimers()
  getSpas = vi.spyOn(ControlMySpaClient.prototype, 'getSpas').mockResolvedValue([SPA])
  getDashboard = vi.spyOn(ControlMySpaClient.prototype, 'getDashboard').mockResolvedValue(DASHBOARD)
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('looking for the spas at startup', () => {
  it('tries again by itself when the first request fails, and then starts polling', async () => {
    getSpas.mockRejectedValueOnce(new Error('getaddrinfo ENOTFOUND iot.controlmyspa.com'))
    const { registered, launch, shutdown } = start()

    await launch()
    expect(registered).toHaveLength(0)

    await vi.advanceTimersByTimeAsync(30 * 1000)
    expect(registered.map(accessory => accessory.displayName)).toEqual(['Hot Tub'])
    expect(getDashboard).toHaveBeenCalledTimes(1)

    await vi.advanceTimersByTimeAsync(3 * MINUTE)
    expect(getDashboard).toHaveBeenCalledTimes(4)
    // found, so there is nothing left to look for
    expect(getSpas).toHaveBeenCalledTimes(2)
    shutdown()
  })

  it('tries again when the list comes back empty, and says so once', async () => {
    getSpas.mockResolvedValueOnce([]).mockResolvedValueOnce([])
    const { registered, unregistered, log, launch, shutdown } = start()

    await launch()
    await vi.advanceTimersByTimeAsync(2 * MINUTE)

    expect(registered).toHaveLength(1)
    expect(unregistered).toHaveLength(0)
    expect(log.warn).toHaveBeenCalledTimes(1)
    shutdown()
  })

  it('waits longer after each try, up to five minutes', async () => {
    const times: number[] = []
    const began = Date.now()
    getSpas.mockImplementation(async () => {
      times.push((Date.now() - began) / 1000)
      throw new Error('spa list request failed with status 503')
    })
    const { launch, shutdown } = start()

    await launch()
    await vi.advanceTimersByTimeAsync(20 * MINUTE)

    expect(times).toEqual([0, 30, 90, 210, 450, 750, 1050])
    shutdown()
  })

  it('stops trying when Homebridge shuts down', async () => {
    getSpas.mockRejectedValue(new Error('spa list request failed with status 503'))
    const { launch, shutdown } = start()

    await launch()
    shutdown()
    await vi.advanceTimersByTimeAsync(60 * MINUTE)

    expect(getSpas).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('leaves no timer behind when Homebridge shuts down during a try', async () => {
    let answer!: (spas: CmsSpaSummary[]) => void
    getSpas.mockReturnValue(new Promise(resolve => (answer = resolve)))
    const { registered, launch, shutdown } = start()

    const launched = launch()
    shutdown()
    answer([SPA])
    await launched

    expect(registered).toHaveLength(0)
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe('a wrong password at startup', () => {
  it('is not sent on every try', async () => {
    getSpas.mockRestore()
    let logins = 0
    vi.spyOn(ControlMySpaClient.prototype as any, 'requestJson').mockImplementation(async () => {
      logins += 1
      return { statusCode: 401, body: {} }
    })
    const { log, launch, shutdown } = start()

    await launch()
    await vi.advanceTimersByTimeAsync(24 * 60 * MINUTE)

    // one that was never tried again would not notice an unblocked account
    expect(logins).toBeGreaterThan(20)
    expect(logins).toBeLessThan(35)
    expect(log.error).toHaveBeenCalledTimes(logins)
    shutdown()
  })
})
