import type { ControlMySpaPlatform } from '../platform.js'
import type { CmsDashboard, devicesConfig } from '../settings.js'

import * as hap from '@homebridge/hap-nodejs'
import { describe, expect, it } from 'vitest'

import { MISSING_ANSWERS_BEFORE_REMOVAL, SpaAccessory } from './spa.js'

const { Characteristic, HAPStatus, Service } = hap
const FAILURE = HAPStatus.SERVICE_COMMUNICATION_FAILURE

const PUMP = {
  componentType: 'PUMP',
  port: '0',
  value: 'HIGH',
  availableValues: ['OFF', 'LOW', 'HIGH'],
}
const BLOWER = {
  componentType: 'BLOWER',
  port: '0',
  value: 'HIGH',
  availableValues: ['OFF', 'HIGH'],
}
const DASHBOARD: CmsDashboard = {
  currentTemp: 100,
  desiredTemp: 102,
  heaterMode: 'READY',
  isPanelLocked: true,
  components: [PUMP, BLOWER],
}

function makeSpa(deviceConfig: devicesConfig = {}) {
  const logs: string[] = []
  const log = async (m: string) => void logs.push(m)
  const platform = {
    hap,
    version: '9.9.9',
    debugLog: log,
    infoLog: log,
    warnLog: log,
  } as unknown as ControlMySpaPlatform
  const accessory: any = new hap.Accessory('Hot Tub', hap.uuid.generate('spa123'))
  const spa = new SpaAccessory(platform, accessory, { _id: 'spa123' }, deviceConfig)
  const read = (service: any, type: any) => accessory.getService(service).getCharacteristic(type).handleGetRequest()
  return { spa, accessory, read, logs }
}

/**
 * A state that is not known used to be answered with a guess: heater off,
 * 10 °C and panel unlocked, while the spa could be heating and locked.
 */
describe('a state the spa has not reported', () => {
  const thermostat = [
    ['heater', Characteristic.CurrentHeatingCoolingState],
    ['heater target', Characteristic.TargetHeatingCoolingState],
    ['water temperature', Characteristic.CurrentTemperature],
    ['set temperature', Characteristic.TargetTemperature],
    ['display unit', Characteristic.TemperatureDisplayUnits],
  ] as const

  it.each(thermostat)('answers with an error for the %s before the first state is loaded', async (_name, type) => {
    const { read } = makeSpa()

    await expect(read(Service.Thermostat, type)).rejects.toBe(FAILURE)
  })

  it('answers with an error for the panel lock before the first state is loaded', async () => {
    const { spa, read } = makeSpa({ showPanelLock: true })

    await expect(read(Service.LockMechanism, Characteristic.LockCurrentState)).rejects.toBe(FAILURE)
    await expect(read(Service.LockMechanism, Characteristic.LockTargetState)).rejects.toBe(FAILURE)

    spa.updateFromDashboard(DASHBOARD)
    await expect(read(Service.LockMechanism, Characteristic.LockCurrentState)).resolves.toBe(1)
  })

  it('answers as normal once the state is loaded', async () => {
    const { spa, read } = makeSpa()
    spa.updateFromDashboard(DASHBOARD)

    await expect(read(Service.Thermostat, Characteristic.CurrentHeatingCoolingState)).resolves.toBe(1)
    await expect(read(Service.Thermostat, Characteristic.TargetTemperature)).resolves.toBe(39)
    await expect(read(Service.Thermostat, Characteristic.TemperatureDisplayUnits)).resolves.toBe(1)
    await expect(read(Service.Fanv2, Characteristic.RotationSpeed)).resolves.toBe(100)
  })

  it('does not push a guess when an answer leaves the heater and temperature out', async () => {
    const { spa, accessory, read } = makeSpa()
    spa.updateFromDashboard(DASHBOARD)
    spa.updateFromDashboard({
      components: [PUMP, BLOWER],
    })

    const service = accessory.getService(Service.Thermostat)
    expect(service.getCharacteristic(Characteristic.CurrentHeatingCoolingState).value).toBe(1)
    expect(service.getCharacteristic(Characteristic.TargetHeatingCoolingState).value).toBe(1)
    expect(service.getCharacteristic(Characteristic.TargetTemperature).value).toBe(39)
    expect(service.getCharacteristic(Characteristic.CurrentTemperature).value).toBeCloseTo(37.8)
    await expect(read(Service.Thermostat, Characteristic.TargetTemperature)).rejects.toBe(FAILURE)
  })

  it('does not call the pump and blower off when an answer lists no components', async () => {
    const { spa, read } = makeSpa()
    spa.updateFromDashboard(DASHBOARD)
    spa.updateFromDashboard({ ...DASHBOARD, components: [] })

    await expect(read(Service.Fanv2, Characteristic.Active)).rejects.toBe(FAILURE)
    await expect(read(Service.Fanv2, Characteristic.RotationSpeed)).rejects.toBe(FAILURE)
    await expect(read(Service.Switch, Characteristic.On)).rejects.toBe(FAILURE)
  })
})

/**
 * One answer that listed the pump but not the blower used to remove the blower
 * tile at once, and the scenes and automations that used it went with it.
 */
describe('a component that is missing from an answer', () => {
  const WITHOUT_BLOWER = {
    ...DASHBOARD,
    components: [PUMP],
  }

  it('keeps its tile, which shows no state until the spa reports it again', async () => {
    const { spa, accessory, read } = makeSpa()
    spa.updateFromDashboard(DASHBOARD)
    const tile = accessory.getService(Service.Switch)

    spa.updateFromDashboard(WITHOUT_BLOWER)
    expect(accessory.getService(Service.Switch)).toBe(tile)
    await expect(read(Service.Switch, Characteristic.On)).rejects.toBe(FAILURE)

    spa.updateFromDashboard(DASHBOARD)
    await expect(read(Service.Switch, Characteristic.On)).resolves.toBe(true)
  })

  it('loses its tile only after being missing many times in a row, and the log says so', () => {
    const { spa, accessory, logs } = makeSpa()
    const miss = (times: number) => {
      for (let i = 0; i < times; i += 1) {
        spa.updateFromDashboard(WITHOUT_BLOWER)
      }
    }
    spa.updateFromDashboard(DASHBOARD)
    miss(MISSING_ANSWERS_BEFORE_REMOVAL - 1)
    // one complete answer starts the count again
    spa.updateFromDashboard(DASHBOARD)
    miss(MISSING_ANSWERS_BEFORE_REMOVAL - 1)
    expect(accessory.getService(Service.Switch)).toBeDefined()

    miss(1)
    expect(accessory.getService(Service.Switch)).toBeUndefined()
    expect(accessory.getService(Service.Fanv2)).toBeDefined()
    expect(logs.filter(line => line.includes('has not reported Blower'))).toHaveLength(1)
  })
})
