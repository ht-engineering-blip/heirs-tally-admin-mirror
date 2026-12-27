'use client'

import app from '@/types/server'
import { treaty } from '@elysiajs/eden'
import { signOut } from 'next-auth/react'

const API_URL = typeof window !== 'undefined'
  ? `${window.location.origin}/api/v1`
  : '/api/v1'

// The login token is in an HttpOnly cookie that only the /api/v1/tenants proxy reads.
// Nothing in the browser can see it, so requests here carry no Authorization header.

// Singleton refresh promise — prevents multiple simultaneous refresh calls
// when several requests 401 at the same time.
let refreshPromise: Promise<boolean> | null = null

function refreshLogin(): Promise<boolean> {
  refreshPromise ??= fetch(`${API_URL}/tenants/v1/auth/refresh`, { method: 'POST' })
    .then((res) => res.ok, () => false)
    .finally(() => {
      refreshPromise = null
    })
  return refreshPromise
}

let isSigningOut = false

function triggerSignOut() {
  if (isSigningOut || typeof window === 'undefined') return
  isSigningOut = true
  signOut({ callbackUrl: '/auth/login' }).finally(() => {
    isSigningOut = false
  })
}

// Fetcher used by Eden Treaty — intercepts 401, attempts token refresh,
// retries the original request once with the new token before giving up.
export async function fetchWithRefresh(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<Response> {
  const res = await fetch(input, init ?? {})

  if (res.status !== 401) return res

  if (!(await refreshLogin())) {
    triggerSignOut()
    return res
  }

  return fetch(input, init ?? {})
}

const sharedConfig = {
  fetch: { credentials: 'include' as const },
  headers: [{ 'Content-Type': 'application/json' }],
  fetcher: fetchWithRefresh,
}

export const api = treaty<typeof app>(API_URL, sharedConfig)


export function getTenantApiClient() {
  return treaty<typeof app>(`${API_URL}/tenants`, sharedConfig)
}

// The listener connects straight to the backend, so it sends a short pass (see getLivePass).
export function createTenantWebhookListener(webhookURL: string, pass: string) {
  return treaty<typeof app>(webhookURL, { headers: { Authorization: `Bearer ${pass}` } })
}

// Admin auth uses the backend token in the encrypted session cookie (forwarded by the
// /api/v1/admin proxy), not a rotating tenant access token — so the refresh-and-signOut logic in
// fetchWithRefresh doesn't apply here. A 401 on this client should just surface as a
// normal error response for the caller to handle, not force-sign-out the admin.
const adminConfig = {
  fetch: { credentials: 'include' as const },
  headers: [{ 'Content-Type': 'application/json' }],
}

export function getAdminApiClient() {
  return treaty<typeof app>(`${API_URL}/admin`, adminConfig)
}

// Direct fetch helper for non-Eden routes — same refresh-and-retry logic.
export async function fetchAdminApi<T = any>(
  path: string,
  options?: RequestInit
): Promise<T> {
  const url = `${API_URL}${path}`

  const response = await fetchWithRefresh(url, {
    ...options,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...options?.headers,
    },
  })

  if (!response.ok) {
    throw new Error(`API Error: ${response.statusText}`)
  }

  return response.json()
}
