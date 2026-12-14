// Platform-admin NRS test invoices — known-good invoices sent to FIRS's
// validate endpoint on a schedule, to catch NRS rule changes before tenants'
// real invoices start failing. Routed through the existing /api/v1/admin
// proxy, whose static x-admin-key already authenticates every call here.

export type NrsTestOutcome = 'passed' | 'rejected' | 'unavailable'
export type NrsTestChange = 'first_result' | 'started_failing' | 'started_passing' | 'error_changed'

export interface NrsTest {
  id: string
  name: string
  description?: string
  invoiceTypeCode: string
  payload: any
  enabled: boolean
  baseline?: { outcome: NrsTestOutcome; at: string }
  lastRun?: {
    ranAt: string
    outcome: NrsTestOutcome
    httpStatus?: number
    errorText?: string
    change?: NrsTestChange
  }
}

export interface NrsTestRun {
  id: string
  testId: string
  testName: string
  invoiceTypeCode: string
  trigger: 'schedule' | 'manual'
  ranAt: string
  outcome: NrsTestOutcome
  httpStatus?: number
  errorText?: string
  fingerprint?: string
  durationMs: number
  change?: NrsTestChange
  previousOutcome?: NrsTestOutcome
}

export interface TestSchedule {
  enabled: boolean
  intervalHours: number
  configured: boolean
  nextRunAt?: string
  updatedBy?: string
  updatedAt?: string
}

const BASE_PATH = '/api/v1/admin'

async function nrsFetch<T>(path: string, options: RequestInit = {}, params?: Record<string, any>): Promise<T> {
  const url = new URL(`${window.location.origin}${BASE_PATH}${path}`)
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
    const error: any = new Error(json?.error || json?.message || 'Request failed')
    error.statusCode = res.status
    throw error
  }

  return json
}

export function createNrsTestsApi() {
  return {
    getTests: () => nrsFetch<{ success: true; data: NrsTest[] }>('/v1/admin/nrs-tests'),

    getTest: (id: string) => nrsFetch<{ success: true; data: NrsTest }>(`/v1/admin/nrs-tests/${encodeURIComponent(id)}`),

    createTest: (payload: { name: string; description?: string; payload: any; enabled?: boolean }) =>
      nrsFetch<{ success: true; data: NrsTest }>('/v1/admin/nrs-tests', { method: 'POST', body: JSON.stringify(payload) }),

    tryTest: (payload: { payload: any }) =>
      nrsFetch<{ success: true; data: { outcome: NrsTestOutcome; httpStatus?: number; errorText?: string } }>(
        '/v1/admin/nrs-tests/try',
        { method: 'POST', body: JSON.stringify(payload) },
      ),

    patchTest: (id: string, payload: Partial<{ name: string; description: string; payload: any; enabled: boolean }>) =>
      nrsFetch<{ success: true; data: NrsTest }>(`/v1/admin/nrs-tests/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),

    runAll: () =>
      nrsFetch<{ success: true; data: { ran: number; changed: number; runs: NrsTestRun[] } }>('/v1/admin/nrs-tests/run', {
        method: 'POST',
      }),

    runOne: (id: string) =>
      nrsFetch<{ success: true; data: NrsTestRun }>(`/v1/admin/nrs-tests/${encodeURIComponent(id)}/run`, { method: 'POST' }),

    getRuns: (params?: { testId?: string; changesOnly?: boolean; outcome?: NrsTestOutcome; page?: number; limit?: number }) =>
      nrsFetch<{ success: true; data: NrsTestRun[]; pagination: { page: number; limit: number; total: number; totalPages: number } }>(
        '/v1/admin/nrs-tests/runs',
        {},
        params,
      ),

    getSchedule: () => nrsFetch<TestSchedule>('/v1/admin/nrs-tests/schedule'),

    updateSchedule: (payload: { enabled?: boolean; intervalHours?: number }) =>
      nrsFetch<TestSchedule>('/v1/admin/nrs-tests/schedule', { method: 'PUT', body: JSON.stringify(payload) }),
  }
}
