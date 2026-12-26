import type {
  CreatePlatformAdminPayload,
  PlatformAdminSummary,
  UpdatePlatformAdminPayload,
} from '@/types/platform-admin'

// Account provisioning is for super admins only. Like monitoring data, it goes
// through the /api/v1/admin proxy, which forwards the signed-in admin's token.
async function platformAdminAccountsFetch<T>(
  path: string,
  options: RequestInit = {},
  params?: Record<string, any>
): Promise<T> {
  const url = new URL(`${window.location.origin}/api/v1/admin${path}`)
  if (params) {
    Object.entries(params).forEach(([key, value]) => {
      if (value != null && value !== '') url.searchParams.set(key, String(value))
    })
  }

  const res = await fetch(url.toString(), {
    ...options,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
  })

  const json = await res.json().catch(() => ({}))

  if (!res.ok || json?.success === false) {
    throw new Error(json?.error || json?.message || 'Request failed')
  }

  return json
}

export function createPlatformAdminAccountsApi() {
  return {
    list: (page = 1, limit = 20) =>
      platformAdminAccountsFetch<{
        success: true
        data: { items: PlatformAdminSummary[]; total: number; page: number; limit: number }
      }>('/v1/admin/platform-users', {}, { page, limit }),

    create: (payload: CreatePlatformAdminPayload) =>
      platformAdminAccountsFetch<{ success: true; data: PlatformAdminSummary }>('/v1/admin/platform-users', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),

    update: (userId: string, payload: UpdatePlatformAdminPayload) =>
      platformAdminAccountsFetch<{ success: true; data: PlatformAdminSummary }>(`/v1/admin/platform-users/${userId}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),

    /** Removes the account for good; to block someone for a while, set the status to suspended. */
    remove: (userId: string) =>
      platformAdminAccountsFetch<{ success: true; data: { userId: string; deleted: true } }>(
        `/v1/admin/platform-users/${encodeURIComponent(userId)}`,
        { method: 'DELETE' }
      ),
  }
}
