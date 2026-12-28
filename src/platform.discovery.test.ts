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

/**
 * Before the spa is found a restored tile has nothing behind it. HAP would say
 * yes to "heater off" or "panel locked" while nothing was sent to the spa.
 */
describe('a restored accessory', () => {
  const { Characteristic, HAPStatus, Service } = hap
  const FAILURE = HAPStatus.SERVICE_COMMUNICATION_FAILURE

  /** The accessory as Homebridge restores it: services with saved values, and no handlers */
  function restored() {
    const accessory = makeAccessory('Hot Tub', hap.uuid.generate(SPA._id))
    accessory.addService(Service.Thermostat, 'Spa Water', 'SpaWater')
    accessory.addService(Service.LockMechanism, 'Panel Lock', 'PanelLock')
    accessory.addService(Service.Switch, 'Blower', 'blower-0')
    return accessory
  }

  const withBlower: CmsDashboard = {
    ...DASHBOARD,
    components: [
      {
        componentType: 'BLOWER',
        port: '0',
        value: 'HIGH',
        availableValues: ['OFF', 'HIGH'],
      },
    ],
  }

  it('answers reads and commands with an error until the spa is found', async () => {
    getSpas.mockRejectedValue(new Error('spa list request failed with status 503'))
    const { platform, launch, shutdown } = start()
    const accessory = restored()
    platform.configureAccessory(accessory)
    await launch()

    const thermostat = accessory.getService(Service.Thermostat)
    const lock = accessory.getService(Service.LockMechanism)
    const blower = accessory.getService(Service.Switch)
    for (const [service, type, value] of [
      [thermostat, Characteristic.TargetHeatingCoolingState, 0],
      [thermostat, Characteristic.TargetTemperature, 20],
      [lock, Characteristic.LockTargetState, 1],
      [blower, Characteristic.On, false],
    ]) {
      await expect(service.getCharacteristic(type).handleGetRequest()).rejects.toBe(FAILURE)
      await expect(service.getCharacteristic(type).handleSetRequest(value)).rejects.toBe(FAILURE)
    }
    // its name is known, whether or not the spa is
    await expect(thermostat.getCharacteristic(Characteristic.Name).handleGetRequest()).resolves.toBe('Spa Water')
    shutdown()
  })

  it('works as normal once the spa is found', async () => {
    getSpas.mockRejectedValueOnce(new Error('spa list request failed with status 503'))
    getDashboard.mockResolvedValue(withBlower)
    const setHeaterMode = vi.spyOn(ControlMySpaClient.prototype, 'setHeaterMode').mockResolvedValue()
    const { platform, registered, unregistered, launch, shutdown } = start()
    const accessory = restored()
    platform.configureAccessory(accessory)
    await launch()
    await vi.advanceTimersByTimeAsync(30 * 1000)

    const thermostat = accessory.getService(Service.Thermostat)
    await expect(thermostat.getCharacteristic(Characteristic.CurrentTemperature).handleGetRequest()).resolves.toBeCloseTo(37.8)
    await expect(accessory.getService(Service.Switch).getCharacteristic(Characteristic.On).handleGetRequest()).resolves.toBe(true)
    await thermostat.getCharacteristic(Characteristic.TargetHeatingCoolingState).handleSetRequest(0)
    expect(setHeaterMode).toHaveBeenCalledWith(SPA._id, 'REST')
    // the plugin has no handler of its own for this one, so none may be left over
    await thermostat.getCharacteristic(Characteristic.TemperatureDisplayUnits).handleSetRequest(0)
    expect(registered).toHaveLength(0)
    expect(unregistered).toHaveLength(0)
    shutdown()
  })

  it('keeps the error on a pump, blower or light until its state is loaded', async () => {
    getDashboard.mockRejectedValue(new Error('dashboard request failed with status 503'))
    const { platform, launch, shutdown } = start()
    const accessory = restored()
    platform.configureAccessory(accessory)
    await launch()

    const on = accessory.getService(Service.Switch).getCharacteristic(Characteristic.On)
    await expect(on.handleSetRequest(true)).rejects.toBe(FAILURE)

    getDashboard.mockResolvedValue(withBlower)
    await vi.advanceTimersByTimeAsync(MINUTE)
    await expect(on.handleGetRequest()).resolves.toBe(true)
    shutdown()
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
