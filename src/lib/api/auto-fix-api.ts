// Platform-admin Auto-Fix endpoints — recorded FIRS errors and the fix
// rules that clear them. Routed through the existing /api/v1/admin proxy,
// whose static x-admin-key already authenticates every call here.

export type FixState = 'candidate' | 'active' | 'preemptive' | 'retired'

export interface AutoFixErrorFix {
  fixId: string
  attempts: number
  successes: number
  state: FixState
}

export interface AutoFixError {
  fingerprint: string
  normalizedText: string
  sampleRawText: string
  occurrences: number
  firstSeenAt: string
  lastSeenAt: string
  fixed: boolean
  fixes: AutoFixErrorFix[]
  tenantCount?: number
  spikeAlertedAt?: string | null
}

export interface AutoFixErrorsResponse {
  success: true
  data: AutoFixError[]
  pagination: { page: number; limit: number; total: number; totalPages: number }
  meta: { total: number; page: number; limit: number; pages: number; status: string }
}

export type FixActionOp =
  | 'set_case'
  | 'trim'
  | 'strip_chars'
  | 'parse_number'
  | 'copy_if_missing'
  | 'map_value'
  | 'remove_if_invalid'

export interface FixAction {
  op: FixActionOp
  path: string
  case?: 'upper' | 'lower'
  chars?: string
  from?: string[]
  map?: Record<string, string>
  caseInsensitive?: boolean
  pattern?: 'uuid' | 'iso_date' | 'currency_code' | 'quantity_code' | 'firs_tin' | 'hsn_code' | 'digits'
}

export type FixScope =
  | { level: 'global' }
  | { level: 'tenant'; key: string }
  | { level: 'erp'; key: string }

export interface FixHistoryEntry {
  at: string
  by?: string
  reason: string
  change: string
}

export interface FixRule {
  fixId: string
  kind: 'builtin' | 'rule'
  description: string
  triggers: string[]
  actions: FixAction[]
  scope?: FixScope
  enabled: boolean
  runsWithoutAutoFix?: boolean
  state: FixState
  attempts: number
  successes: number
  history?: FixHistoryEntry[]
  problems?: string[]
}

export interface FixRuleTestResult {
  triggered: boolean
  matchedTriggers: string[]
  changed: boolean
  changes: { path: string; before: any; after: any }[]
  invoice: any
}

const BASE_PATH = '/api/v1/admin'

async function autoFixFetch<T>(path: string, options: RequestInit = {}, params?: Record<string, any>): Promise<T> {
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
    error.details = json?.details
    error.statusCode = res.status
    throw error
  }

  return json
}

export function createAutoFixApi() {
  return {
    getErrors: (params?: { status?: 'unfixed' | 'fixed' | 'all'; page?: number; limit?: number }) =>
      autoFixFetch<AutoFixErrorsResponse>('/v1/admin/auto-fix/errors', {}, params),

    getRules: () =>
      autoFixFetch<{ success: true; data: FixRule[] }>('/v1/admin/auto-fix/rules'),

    getRule: (fixId: string) =>
      autoFixFetch<{ success: true; data: FixRule }>(`/v1/admin/auto-fix/rules/${encodeURIComponent(fixId)}`),

    testRule: (payload: { triggers: string[]; actions: FixAction[]; sample: { errorText: string; invoice: any } }) =>
      autoFixFetch<{ success: true; data: FixRuleTestResult }>('/v1/admin/auto-fix/rules/test', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),

    createRule: (payload: {
      fixId: string
      description: string
      triggers: string[]
      actions: FixAction[]
      scope: FixScope
      reason: string
      sample: { errorText: string; invoice: any }
      runsWithoutAutoFix?: boolean
      enabled?: boolean
    }) =>
      autoFixFetch<{ success: true; data: FixRule }>('/v1/admin/auto-fix/rules', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),

    patchRule: (
      fixId: string,
      payload: Partial<{
        description: string
        triggers: string[]
        actions: FixAction[]
        scope: FixScope
        reason: string
        runsWithoutAutoFix: boolean
        enabled: boolean
      }>,
    ) =>
      autoFixFetch<{ success: true; data: FixRule }>(`/v1/admin/auto-fix/rules/${encodeURIComponent(fixId)}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
  }
}
