// @vitest-environment node
import Cookies from 'js-cookie'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { authOptions } from '@/lib/auth/config'
import { endTenantLogin } from '@/lib/auth/end-tenant-login'
import { pageAfterLogin } from '@/lib/auth/next-page'
import nextConfig from '../../next.config.js'

vi.mock('js-cookie', () => {
  const saved = new Map<string, string>()
  return {
    default: {
      get: (name: string) => saved.get(name),
      set: (name: string, value: string) => saved.set(name, value),
      remove: (name: string) => saved.delete(name),
    },
  }
})

const backend = vi.fn()
const adminSignsOut = (token: object | null) => (authOptions.events as any).signOut({ token })

beforeEach(() => {
  vi.stubGlobal('fetch', backend)
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  backend.mockReset().mockResolvedValue(new Response('{}'))
  Cookies.remove('access_token', { path: '/' })
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('page after login', () => {
  it.each([
    '//evil.com',
    '///evil.com',
    '/\\evil.com',
    '/\t/evil.com',
    '/\n/evil.com',
    '/.//evil.com',
    '/x/..//evil.com',
    'https://evil.com',
    'javascript:alert(1)',
    'evil.com',
    '//',
    '',
    null,
  ])('ignores %j', (next) => {
    expect(pageAfterLogin(next)).toBe('/dashboard')
  })

  it.each(['/dashboard/invoices?page=2#top', '/auth/verify-email?_u=abc', '/dashboard?back=https://a.com'])('keeps %s', (next) => {
    expect(pageAfterLogin(next)).toBe(next)
  })
})

describe('company sign-out', () => {
  it('cancels the login on the backend and removes it here', async () => {
    Cookies.set('access_token', 'tok', { path: '/' })
    await endTenantLogin()
    const [url, init] = backend.mock.calls[0]
    expect(url).toBe('/api/v1/tenants/v1/auth/sign-out')
    expect(init).toMatchObject({ method: 'POST', headers: { Authorization: 'Bearer tok' } })
    expect(Cookies.get('access_token')).toBeUndefined()
  })

  it('still signs out here when the backend fails', async () => {
    for (const failure of [() => Promise.reject(new Error('down')), async () => new Response('', { status: 500 })]) {
      Cookies.set('access_token', 'tok', { path: '/' })
      backend.mockImplementation(failure)
      await endTenantLogin()
      expect(Cookies.get('access_token')).toBeUndefined()
    }
  })

  it('calls nothing when no company is signed in', async () => {
    await endTenantLogin()
    expect(backend).not.toHaveBeenCalled()
  })
})

describe('admin sign-out', () => {
  it("cancels the admin's own login on the backend", async () => {
    await adminSignsOut({ role: 'PLATFORM_ADMIN', adminToken: 'admin-tok' })
    const [url, init] = backend.mock.calls[0]
    expect(url).toMatch(/\/v1\/auth\/sign-out$/)
    expect(init).toMatchObject({ method: 'POST', headers: { Authorization: 'Bearer admin-tok' } })
  })

  it('does not fail when the backend is down or there is no admin token', async () => {
    backend.mockRejectedValue(new Error('down'))
    await adminSignsOut({ adminToken: 'admin-tok' })
    backend.mockClear()
    await adminSignsOut({ role: 'BUSINESS_ADMIN' })
    await adminSignsOut(null)
    expect(backend).not.toHaveBeenCalled()
  })
})

it('no other site may show the dashboard inside its own page', async () => {
  const [{ source, headers }] = await nextConfig.headers()
  expect(source).toBe('/:path*')
  expect(headers).toContainEqual({ key: 'X-Frame-Options', value: 'DENY' })
  expect(headers).toContainEqual({ key: 'Content-Security-Policy', value: "frame-ancestors 'none'" })
})
