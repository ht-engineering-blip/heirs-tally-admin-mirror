import { getToken } from 'next-auth/jwt'
import type { User } from 'next-auth'
import type { PlatformAdminLoginResponse, PlatformAdminMeResponse } from '@/types/platform-admin'
import { API_BASE_URL } from '@/lib/api/base-url'

// Server-side only. Admin logins are checked by the backend, and the token it
// returns is kept in the encrypted, HttpOnly session cookie: browser code never
// sees it, and the admin proxy reads it from there.

async function authRequest<T>(path: string, init: RequestInit): Promise<T | null> {
  const response = await fetch(`${API_BASE_URL}/v1/auth${path}`, {
    ...init,
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json', ...init.headers },
  })
  if (!response.ok) return null
  return (await response.json()) as T
}

/** Signs a super admin in with the key they typed. `null` when the backend refuses it. */
export async function signInSuperAdmin(key: string): Promise<User | null> {
  const result = await authRequest<Pick<PlatformAdminLoginResponse, 'data'>>('/super-admin', {
    method: 'POST',
    body: JSON.stringify({ key }),
  })
  if (!result?.data?.token) return null
  return { id: '1', name: 'Super Admin', role: 'SUPER_ADMIN', adminToken: result.data.token }
}

/** Builds a platform admin's session from the backend's record, not from what the browser claims. */
export async function signInPlatformAdmin(token: string): Promise<User | null> {
  const result = await authRequest<PlatformAdminMeResponse>('/me', {
    headers: { Authorization: `Bearer ${token}` },
  })
  if (result?.data?.type !== 'platform_admin') return null
  const { user } = result.data
  return {
    id: user.id,
    name: `${user.firstName} ${user.lastName}`,
    email: user.email,
    role: 'PLATFORM_ADMIN',
    modulePermissions: user.modulePermissions,
    adminToken: token,
  }
}

/** Cancels an admin's login on the backend, so a copy of the token stops working. Never blocks signing out. */
export async function endAdminLogin(token: string): Promise<void> {
  try {
    const response = await fetch(`${API_BASE_URL}/v1/auth/sign-out`, {
      method: 'POST',
      cache: 'no-store',
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(5000),
    })
    if (!response.ok) console.warn('The backend did not cancel an admin login:', response.status)
  } catch {
    console.warn('The backend could not be reached to cancel an admin login')
  }
}

/** Whether a backend token is missing, unreadable or past its expiry. */
export function isTokenExpired(token: string | undefined): boolean {
  try {
    const { exp } = JSON.parse(Buffer.from(token!.split('.')[1], 'base64url').toString())
    return typeof exp !== 'number' || exp * 1000 <= Date.now()
  } catch {
    return true
  }
}

/** The signed-in admin's role and backend token, or `null` when the caller is not a signed-in admin. */
export async function readAdminSession(request: Request): Promise<{ role: string; token: string } | null> {
  const secret = process.env.NEXTAUTH_SECRET
  if (!secret) return null

  const isSecure = /__Secure-authjs\.session-token/.test(request.headers.get('Cookie') || '')
  const cookieName = isSecure ? '__Secure-authjs.session-token' : 'authjs.session-token'
  const session = await getToken({ req: request, secret, cookieName, salt: cookieName })

  if (!session?.adminToken || isTokenExpired(session.adminToken)) return null
  return { role: session.role, token: session.adminToken }
}
