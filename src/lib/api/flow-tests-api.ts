// Platform-admin Flow tests — generated invoices run through a tenant's own
// event flow, as far as validate (production) or the full FIRS pipeline
// (development/staging only). Routed through the existing /api/v1/admin
// proxy, whose static x-admin-key already authenticates every call here.

export type FlowTestOutcome = 'passed' | 'failed'
export type FlowTestMode = 'full' | 'validate_only'
export type FlowTestStepStatus = 'passed' | 'failed' | 'skipped'

export interface FlowTestStep {
  step: string
  document: string
  status: FlowTestStepStatus
  durationMs: number
  message?: string
}

export interface FlowTest {
  id: string
  name: string
  tenantId: string
  eventType: string
  lineCount: number
  enabled: boolean
  lastRun?: {
    ranAt: string
    outcome: FlowTestOutcome
    failedStep?: string
    message?: string
  }
}

export interface FlowTestRun {
  id: string
  testId?: string
  testName?: string
  tenantId: string
  eventType: string
  lineCount: number
  trigger: 'schedule' | 'manual'
  mode: FlowTestMode
  outcome: FlowTestOutcome
  invoiceNumber?: string
  irn?: string
  ranAt: string
  durationMs: number
  steps: FlowTestStep[]
}

export interface FlowTestPreview {
  payload: any
  lineCount: number
  taxExclusiveAmount: number
  taxAmount: number
  payableAmount: number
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

async function flowTestsFetch<T>(path: string, options: RequestInit = {}, params?: Record<string, any>): Promise<T> {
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

export function createFlowTestsApi() {
  return {
    getTests: () => flowTestsFetch<{ success: true; data: FlowTest[] }>('/v1/admin/flow-tests'),

    getMode: () => flowTestsFetch<{ mode: FlowTestMode }>('/v1/admin/flow-tests/mode'),

    createTest: (payload: { name: string; tenantId: string; eventType: string; lineCount: number; enabled?: boolean }) =>
      flowTestsFetch<{ success: true; data: FlowTest }>('/v1/admin/flow-tests', { method: 'POST', body: JSON.stringify(payload) }),

    preview: (payload: { tenantId: string; eventType: string; lineCount: number }) =>
      flowTestsFetch<{ success: true; data: FlowTestPreview }>('/v1/admin/flow-tests/preview', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),

    tryTest: (payload: { tenantId: string; eventType: string; lineCount: number }) =>
      flowTestsFetch<{ success: true; data: FlowTestRun }>('/v1/admin/flow-tests/try', { method: 'POST', body: JSON.stringify(payload) }),

    runAll: () =>
      flowTestsFetch<{ success: true; data: { ran: number; failed: number; runs: FlowTestRun[] } }>('/v1/admin/flow-tests/run', {
        method: 'POST',
      }),

    runOne: (id: string) =>
      flowTestsFetch<{ success: true; data: FlowTestRun }>(`/v1/admin/flow-tests/${encodeURIComponent(id)}/run`, { method: 'POST' }),

    getRuns: (params?: { testId?: string; tenantId?: string; outcome?: FlowTestOutcome; page?: number; limit?: number }) =>
      flowTestsFetch<{ success: true; data: FlowTestRun[]; pagination: { page: number; limit: number; total: number; totalPages: number } }>(
        '/v1/admin/flow-tests/runs',
        {},
        params,
      ),

    patchTest: (id: string, payload: Partial<{ name: string; eventType: string; lineCount: number; enabled: boolean }>) =>
      flowTestsFetch<{ success: true; data: FlowTest }>(`/v1/admin/flow-tests/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),

    getSchedule: () => flowTestsFetch<TestSchedule>('/v1/admin/flow-tests/schedule'),

    updateSchedule: (payload: { enabled?: boolean; intervalHours?: number }) =>
      flowTestsFetch<TestSchedule>('/v1/admin/flow-tests/schedule', { method: 'PUT', body: JSON.stringify(payload) }),
  }
}
