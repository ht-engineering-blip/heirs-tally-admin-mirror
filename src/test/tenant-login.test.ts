// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Elysia } from 'elysia'
import tenantRoutes from '../../app/api/v1/[[...slugs]]/routes/tenant.routes'

const app = new Elysia({ prefix: '/api/v1' }).use(tenantRoutes)
const backend = vi.fn()
const TOKEN = 'aaa.bbb.ccc'
const LOGIN = { Cookie: `tally_login=${TOKEN}` }

const send = (path: string, headers: Record<string, string> = {}, method = 'POST') =>
  app.handle(new Request(`https://dash.test/api/v1/tenants${path}`, { method, headers, body: method === 'GET' ? undefined : '{}' }))
const sentToken = () => backend.mock.calls.at(-1)?.[1].headers.Authorization
const answerWithLogin = () =>
  backend.mockImplementation(async () =>
    Response.json({ success: true, data: { token: 'new.login.token', tokenType: 'Bearer', tenant: { id: 't1' } } }),
  )

beforeEach(() => {
  vi.stubGlobal('fetch', backend)
  vi.spyOn(console, 'error').mockImplementation(() => {})
  backend.mockReset().mockImplementation(async () => Response.json({ success: true }))
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('company login token', () => {
  it.each(['/v1/auth', '/v1/auth/', '/v1/auth/team-member', '/v1/auth/set-password', '/v1/auth/refresh', '/v1/team/accept-invite/abc'])(
    '%s saves it in a cookie scripts cannot read, and leaves it out of the reply',
    async (path) => {
      answerWithLogin()
      const response = await send(path)
      expect(await response.text()).not.toContain('new.login.token')
      const cookie = response.headers.getSetCookie()[0]
      expect(cookie).toMatch(/^tally_login=new\.login\.token; /)
      for (const part of ['HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/api/v1/tenants']) expect(cookie).toContain(part)
    },
  )

  it.each(['/v1/auth/firs-oauth', '/v1/auth/platform-admin', '/v1/auth/super-admin', '/v1/tenants/auth/refresh', '/v1/other'])(
    '%s hides a token without signing in with it',
    async (path) => {
      answerWithLogin()
      const response = await send(path, LOGIN)
      expect(await response.text()).not.toContain('new.login.token')
      expect(response.headers.getSetCookie()).toEqual([])
    },
  )

  it('is added to requests from the cookie only', async () => {
    await send('/v1/invoices', LOGIN, 'GET')
    expect(sentToken()).toBe(`Bearer ${TOKEN}`)
    await send('/v1/invoices', { ...LOGIN, Authorization: 'Bearer from.the.page' }, 'GET')
    expect(sentToken()).toBe(`Bearer ${TOKEN}`)
    await send('/v1/invoices', { Authorization: 'Bearer from.the.page' }, 'GET')
    expect(sentToken()).toBeUndefined()
  })

  it("uses the emailed link's token to set a password", async () => {
    await send('/v1/auth/set-password', { ...LOGIN, Authorization: 'Bearer link.tok.en' })
    expect(sentToken()).toBe('Bearer link.tok.en')
  })

  it('drops the old readable cookie and never uses it', async () => {
    const response = await send('/v1/invoices', { Cookie: 'access_token=old.tok.en' }, 'GET')
    expect(sentToken()).toBeUndefined()
    expect(response.headers.getSetCookie()).toEqual(['access_token=; Path=/; Max-Age=0'])
  })

  it('always goes to the backend, whatever the path says', async () => {
    await send('//evil.test/v1/auth', LOGIN)
    expect(new URL(backend.mock.calls[0][0]).host).not.toBe('evil.test')
  })

  it('is removed when it can no longer be renewed, but not when the backend is down', async () => {
    backend.mockImplementation(async () => Response.json({}, { status: 401 }))
    expect((await send('/v1/auth/refresh', LOGIN)).headers.getSetCookie()[0]).toMatch(/^tally_login=; .*Max-Age=0/)
    backend.mockRejectedValue(new Error('down'))
    expect((await send('/v1/auth/refresh', LOGIN)).headers.getSetCookie()).toEqual([])
  })
})

describe('company sign-out', () => {
  it('cancels the login on the backend and removes the cookie', async () => {
    const response = await send('/v1/auth/sign-out', LOGIN)
    expect(sentToken()).toBe(`Bearer ${TOKEN}`)
    expect(response.headers.getSetCookie()[0]).toMatch(/^tally_login=; .*Max-Age=0/)
  })

  it('removes the cookie when the backend is down', async () => {
    backend.mockRejectedValue(new Error('down'))
    expect((await send('/v1/auth/sign-out', LOGIN)).headers.getSetCookie()[0]).toContain('Max-Age=0')
  })

  it('calls nothing when no company is signed in', async () => {
    expect((await send('/v1/auth/sign-out')).status).toBe(200)
    expect(backend).not.toHaveBeenCalled()
  })
})

describe('requests from other sites', () => {
  it.each(['cross-site', 'same-site'])('refuses a change sent from a %s page', async (site) => {
    expect((await send('/v1/invoices', { ...LOGIN, 'Sec-Fetch-Site': site })).status).toBe(403)
    expect(backend).not.toHaveBeenCalled()
  })

  it("accepts the dashboard's own", async () => {
    expect((await send('/v1/invoices', { ...LOGIN, 'Sec-Fetch-Site': 'same-origin' })).status).toBe(200)
  })
})
