import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ControlMySpaClient, LoginPausedError } from './controlmyspa.js'
import { ControlMySpaPlatform } from './platform.js'

const MINUTE = 60 * 1000

/**
 * A changed password used to be sent again on every refresh - about 1,440
 * refused logins a day, each with its own error line, which could get the
 * account blocked.
 */
describe('a login that is refused', () => {
  let client: ControlMySpaClient
  let loginStatus: number
  let logins: number

  beforeEach(() => {
    vi.useFakeTimers()
    loginStatus = 401
    logins = 0
    client = new ControlMySpaClient('someone@example.com', 'secret', {
      debug: () => {},
      warn: () => {},
    })
    vi.spyOn(client as any, 'requestJson').mockImplementation(async (url: any) => {
      if (url.endsWith('/auth/login')) {
        logins += 1
        return loginStatus === 200
          ? {
              statusCode: 200,
              body: {
                data: { accessToken: 'token' },
              },
            }
          : { statusCode: loginStatus, body: {} }
      }
      return {
        statusCode: 200,
        body: {
          data: { spas: [] },
        },
      }
    })
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  /** Ask for the spa list once a minute, as a poll would */
  async function pollFor(minutes: number) {
    for (let i = 0; i < minutes; i += 1) {
      await client.getSpas().catch(() => {})
      vi.advanceTimersByTime(MINUTE)
    }
  }

  it('is not sent again on the next refresh', async () => {
    await expect(client.getSpas()).rejects.toThrow('login failed with status 401 — please check your email and password. Waiting 1 minute(s) before the next login')
    await expect(client.getSpas()).rejects.toBeInstanceOf(LoginPausedError)

    expect(logins).toBe(1)
  })

  it('is tried less and less often, but never given up on', async () => {
    await pollFor(24 * 60)
    expect(logins).toBeLessThan(35)

    const firstDay = logins
    await pollFor(24 * 60)
    expect(logins - firstDay).toBe(24)
  })

  it('goes back to normal once a login works', async () => {
    await pollFor(10)
    loginStatus = 200
    vi.advanceTimersByTime(60 * MINUTE)
    await expect(client.getSpas()).resolves.toEqual([])

    // the token runs out, and the password is refused again: a short wait first
    loginStatus = 401
    vi.advanceTimersByTime(60 * MINUTE)
    await expect(client.getSpas()).rejects.toThrow('Waiting 1 minute(s)')
  })

  it('does not wait after an outage, which is not a refusal', async () => {
    loginStatus = 503
    await expect(client.getSpas()).rejects.toThrow('login failed with status 503')
    loginStatus = 200
    await expect(client.getSpas()).resolves.toEqual([])
  })

  it('reports the refusal, and keeps the waiting in between to the debug log', async () => {
    const errors: string[] = []
    const debug: string[] = []
    const platform = Object.assign(Object.create(ControlMySpaPlatform.prototype) as ControlMySpaPlatform, {
      errorLog: async (m: string) => void errors.push(m),
      debugLog: async (m: string) => void debug.push(m),
    })
    for (let i = 0; i < 5; i += 1) {
      await client.getSpas().catch(async e => platform.reportCloudFailure('Failed to refresh state for Spa Pool', e))
    }

    expect(errors).toHaveLength(1)
    expect(debug).toHaveLength(4)
  })
})
