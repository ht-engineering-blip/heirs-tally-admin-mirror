// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Elysia } from 'elysia'
import { encode } from 'next-auth/jwt'
import { authOptions } from '@/lib/auth/config'
import adminRoutes from '../../app/api/v1/[[...slugs]]/routes/admin.routes'

const SECRET = 'test-secret'
const COOKIE = 'authjs.session-token'
const app = new Elysia({ prefix: '/api/v1' }).use(adminRoutes)
const backend = vi.fn()

const jwt = (secondsLeft: number) => {
  const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')
  return `${part({ alg: 'HS256' })}.${part({ exp: Math.floor(Date.now() / 1000) + secondsLeft })}.sig`
}
const cookie = async (claims: object, secret = SECRET) =>
  `${COOKIE}=${await encode({ token: claims as any, secret, salt: COOKIE })}`
const createTenant = (headers: Record<string, string> = {}) =>
  app.handle(new Request('http://localhost/api/v1/admin/v1/tenants', { method: 'POST', body: '{}', headers }))
const authorize = (credentials: object) => (authOptions.providers[0] as any).options.authorize(credentials)

beforeEach(() => {
  vi.stubEnv('NEXTAUTH_SECRET', SECRET)
  vi.stubEnv('ADMIN_API_KEY', 'must-never-be-sent')
  vi.stubGlobal('fetch', backend)
  backend.mockReset().mockImplementation(async () => Response.json({ success: true }))
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('admin proxy', () => {
  it('refuses callers who are not signed-in admins, without calling the backend', async () => {
    const callers: Record<string, string>[] = [
      {},
      { Authorization: `Bearer ${jwt(60)}` },
      { 'x-admin-key': 'guess' },
      { Cookie: await cookie({ role: 'SUPER_ADMIN' }) },
      { Cookie: await cookie({ role: 'BUSINESS_ADMIN', tenantId: 't1' }) },
      { Cookie: await cookie({ role: 'SUPER_ADMIN', adminToken: jwt(-1) }) },
      { Cookie: await cookie({ role: 'SUPER_ADMIN', adminToken: jwt(60) }, 'forged-secret') },
    ]
    for (const headers of callers) {
      expect((await createTenant(headers)).status).toBe(401)
    }
    expect(backend).not.toHaveBeenCalled()
  })

  it('keeps platform admins to monitoring', async () => {
    const headers = { Cookie: await cookie({ role: 'PLATFORM_ADMIN', adminToken: jwt(60) }) }
    expect((await createTenant(headers)).status).toBe(403)
    expect(backend).not.toHaveBeenCalled()
    const overview = new Request('http://localhost/api/v1/admin/v1/monitoring/overview', { headers })
    expect((await app.handle(overview)).status).toBe(200)
  })

  it("forwards the admin's own token and never a shared key", async () => {
    const adminToken = jwt(60)
    const response = await createTenant({ Cookie: await cookie({ role: 'SUPER_ADMIN', adminToken }) })
    expect(response.status).toBe(200)
    const [, init] = backend.mock.calls[0]
    expect(init.headers.Authorization).toBe(`Bearer ${adminToken}`)
    expect(JSON.stringify(init)).not.toContain('must-never-be-sent')
  })
})

describe('admin sign-in', () => {
  it('asks the backend to check the super admin key', async () => {
    const token = jwt(60)
    backend.mockImplementation(async () => Response.json({ data: { token } }))
    expect(await authorize({ loginKey: 'key' })).toMatchObject({ role: 'SUPER_ADMIN', adminToken: token })
    expect(backend.mock.calls[0][0]).toMatch(/\/v1\/auth\/super-admin$/)

    backend.mockImplementation(async () => Response.json({}, { status: 401 }))
    expect(await authorize({ loginKey: 'wrong' })).toBeNull()
  })

  it('does not accept an admin role claimed by the browser', async () => {
    expect(await authorize({ email: 'a@b.c', role: 'SUPER_ADMIN' })).toBeNull()
    expect(await authorize({ email: 'a@b.c', role: 'PLATFORM_ADMIN' })).toBeNull()

    backend.mockImplementation(async () => Response.json({ data: { type: 'tenant', user: {} } }))
    expect(await authorize({ token: 'tenant-token', role: 'PLATFORM_ADMIN' })).toBeNull()
  })

  it("takes a platform admin's permissions from the backend", async () => {
    const user = { id: 'u1', email: 'p@b.c', firstName: 'P', lastName: 'A', modulePermissions: ['monitoring'] }
    backend.mockImplementation(async () => Response.json({ data: { type: 'platform_admin', user } }))
    const session = await authorize({ token: 't', role: 'PLATFORM_ADMIN', modulePermissions: '["everything"]' })
    expect(session).toMatchObject({ role: 'PLATFORM_ADMIN', modulePermissions: ['monitoring'], adminToken: 't' })
  })

  it('still signs tenants in', async () => {
    expect(await authorize({ email: 'a@b.c', role: 'BUSINESS_ADMIN', tenantId: 't1' })).toMatchObject({
      role: 'BUSINESS_ADMIN',
      tenantId: 't1',
    })
  })
})

describe('admin session', () => {
  const next = (token: object) => (authOptions.callbacks as any).jwt({ token })

  it('ends when the backend token does', async () => {
    expect(await next({ role: 'SUPER_ADMIN', adminToken: jwt(60) })).not.toBeNull()
    expect(await next({ role: 'SUPER_ADMIN', adminToken: jwt(-1) })).toBeNull()
    expect(await next({ role: 'PLATFORM_ADMIN' })).toBeNull()
    expect(await next({ role: 'BUSINESS_ADMIN' })).not.toBeNull()
  })

  it('does not hand the token to the browser', async () => {
    const adminToken = jwt(60)
    const session = await (authOptions.callbacks as any).session({ session: { user: {} }, token: { role: 'SUPER_ADMIN', adminToken } })
    expect(JSON.stringify(session)).not.toContain(adminToken)
  })
})
