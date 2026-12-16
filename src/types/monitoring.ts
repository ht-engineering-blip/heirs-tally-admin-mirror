// Mirrors docs/platform-admin-and-monitoring-api-contract.md — field names
// and nullability are taken directly from that contract, not inferred.

// A mapping template default that filled a field the ERP sent nothing for
// (e.g. today's date for issue_date). Never sent to FIRS as the ERP's own
// data — fix_required ones change what the invoice declares and should be
// flagged for the tenant to fix in the ERP; info ones are just noted.
export interface InvoiceWarning {
  field: string;
  value: string;
  severity: 'fix_required' | 'info';
  message: string;
}

export type FailureCategory =
  | 'schema_validation'
  | 'mapping_configuration'
  | 'business_rule'
  | 'nrs_rejection'
  | 'transport_timeout'
  | 'auth_credential'
  | 'unknown'

// The NRS numeric invoice-type code used as the `documentType` filter/value
// everywhere in monitoring — NOT the "STANDARD_INVOICE"/"CREDIT_NOTE" mapping
// vocabulary used by `documentTypeConfiguration` below. See the warning in
// §3.1 of the contract doc before wiring these two together.
export type NrsDocumentTypeCode = '380' | '381' | '384' | '385' | '388' | '389'

export const NRS_DOCUMENT_TYPE_LABELS: Record<NrsDocumentTypeCode, string> = {
  '380': 'Credit Note',
  '381': 'Commercial Invoice',
  '384': 'Debit Note',
  '385': 'Self Billed Invoice',
  '388': 'Factored Invoice',
  '389': 'Statement of Account',
}

export interface MonitoringFunnel {
  transmitted: number
  validated: number
  /** Current open-failure gauge, not scoped to the period filter. */
  failed: number
  rectified: number
  /** Invoices whose workflowState.delivered is true and aren't currently failed. */
  succeeded: number
  retries: number
}

/** The furthest workflow stage a non-failed invoice has reached. Only
 * 'delivered' is terminal — the rest are still in flight, not successes. */
export type MonitoringSuccessStage = 'delivered' | 'transmitted' | 'signed' | 'validated' | 'transformed' | 'not_started'

export interface MonitoringSuccessStageRow {
  stage: MonitoringSuccessStage
  count: number
  terminal: boolean
}

export interface MonitoringFilters {
  from?: string
  to?: string
  tenantId?: string
  erpSystem?: string
  documentType?: NrsDocumentTypeCode | string
  failureCategory?: FailureCategory
}

export interface MonitoringOverview {
  period: { from: string; to: string }
  filters: {
    tenantId: string | null
    erpSystem: string | null
    documentType: string | null
    failureCategory: string | null
  }
  funnel: MonitoringFunnel
  topFailureReasons: Array<{ category: string; count: number }>
  topSuccessStages: MonitoringSuccessStageRow[]
  /** Current open failures per tenant, not period-scoped. */
  tenantLeaderboard: Array<{ tenantId: string; openFailures: number }>
  documentTypes: Array<{ documentType: string; count: number }>
  dailyTrend: Array<{ date: string; transmitted: number; validated: number; failed: number; succeeded: number }>
  retries: {
    invoiceValidationAttempts: number
    webhookDeliveryRetries: number
  }
  dataCoverage: {
    aggregation: string
    transmitted: string
    validated: string
    failed: string
    rectified: string
    retries: string
    environment: string
    succeeded?: string
    successStages?: string
  }
}

export type DocumentTypeConfigValue =
  | 'STANDARD_INVOICE'
  | 'CREDIT_NOTE'
  | 'DEBIT_NOTE'
  | 'SELF_BILLED_INVOICE'
  | 'FACTORED_INVOICE'
  | 'STATEMENT_OF_ACCOUNT'

export interface MonitoringCompany {
  company: {
    tenantId: string
    businessName: string
    erpSystem: string | null
    status: string
    createdAt: string
  }
  period: { from: string; to: string }
  funnel: MonitoringFunnel
  failureReasons: Array<{ category: string; count: number }>
  successStages: MonitoringSuccessStageRow[]
  // Always all 6 document types, one row each — different vocabulary from
  // the `documentType` query filter, never feed these back into it.
  documentTypeConfiguration: Array<{
    documentType: DocumentTypeConfigValue
    configured: boolean
    source: 'tenant' | 'default' | 'missing'
    status: 'active' | 'draft' | 'deprecated' | 'archived' | null
  }>
  dailyTrend: Array<{ date: string; transmitted: number; validated: number; failed: number; succeeded: number }>
  onboardingToFirstSuccess: {
    firstTransmittedAt: string | null
    firstSuccessAt: string | null
    timeToFirstSuccessMilliseconds: number | null
  }
  timeToResolution: { available: false; reason: string }
  dataCoverage: { eventTimeline: string; mappingState: string; environment: string }
}

export interface MonitoringFailureRow {
  irn: string
  tenantId: string
  erpSystem: string
  status: string
  invoiceNumber?: string
  /** invoice_type_code, if present — see NrsDocumentTypeCode. */
  documentType?: string
  failureCategory: string
  reason?: string
  failedAt?: string
  retryCount: number
  validationAttempts?: number
  resolutionStatus: 'open' | 'rectified'
  timeToResolutionMilliseconds: number | null
  createdAt: string
  updatedAt: string
  detailUrl: string
}

export interface MonitoringFailuresResponse {
  success: true
  data: MonitoringFailureRow[]
  pagination: { page: number; limit: number; total: number; totalPages: number }
  meta: {
    total: number
    page: number
    limit: number
    pages: number
    period: { from: string; to: string }
    filters: {
      tenantId: string | null
      erpSystem: string | null
      documentType: string | null
      failureCategory: string | null
    }
  }
}

export interface MonitoringHealth {
  period: { from: string; to: string }
  api: Array<{
    route: string
    requestCount: number
    errorCount: number
    clientErrorCount: number
    serverErrorCount: number
    timeoutCount: null
    errorRate: number
    p50Seconds: number | null
    p95Seconds: number | null
    p99Seconds: number | null
  }>
  pipeline: Array<{
    step: string
    erpSystem: string
    successCount: number
    failureCount: number
    failureRate: number
    p50Seconds: number | null
    p95Seconds: number | null
    p99Seconds: number | null
  }>
  webhooks: {
    total: number
    delivered: number
    failed: number
    retrying: number
    deliverySuccessRate: number
    totalAttempts: number
  }
  backlog: {
    processing: number
    oldestInFlightAt: string | null
  }
  retryEffectiveness: { available: false; reason: string }
  dataCoverage: {
    apiMetrics: string
    pipelineMetrics: string
    queueDepth: string
    webhookMetrics: string
    endpointDirection: string
  }
}

export interface MonitoringAlert {
  key: 'tenant_failure_rate' | 'cross_tenant_failure_spike' | 'open_failure_age' | 'api_error_rate' | 'api_p95_latency'
  severity: 'warning' | 'critical'
  message: string
  tenantId?: string
  observedValue: number
  threshold: number
}

export interface MonitoringAlertsResponse {
  alerts: MonitoringAlert[]
  thresholds: {
    failureRatePercent: number
    openFailureHours: number
    apiErrorRatePercent: number | null
    apiP95Milliseconds: number | null
    crossTenantFailureCount: number
    source: string
    delivery: string
  }
}

// GET /v1/monitoring/invoices/:irn — shown in the Failure Explorer detail modal.
export interface OutboundInvoiceDetail {
  invoice: {
    irn: string
    erpInvoiceId?: string
    source: string
    tenantId: string
    status: string
    paymentStatus?: string
    paymentDetails?: unknown
    workflowState?: {
      transformed?: boolean
      validated?: boolean
      signed?: boolean
      transmitted?: boolean
      delivered?: boolean
    }
    // The invoice's own pipeline, in run order (e.g. ["validate","sign","transmit"]
    // for a tenant routed straight to Validate). Null/missing when the backend
    // can't tell — fall back to the full standard pipeline in that case.
    // PR #414 changed this from an ordered string[] to an ordered
    // { step: boolean } map (each step mapped to whether it already
    // completed) — both shapes are accepted since older cached rows may
    // still send the array.
    workflowSteps?: string[] | Record<string, boolean> | null
    workflowStepsSource?: string | null
    lastJobError?: {
      action?: string
      error?: string
      errorCode?: string
      failureCategory?: string
      failedAt?: string
      hints?: string[]
    }
    qrCode?: string
    erpSystem?: string
    validationAttempts?: number
    validationErrors?: unknown[]
    metadata?: { warnings?: InvoiceWarning[]; [key: string]: unknown }
    invoiceNumber?: string
    customerName?: string
    invoiceTypeCode: string
    invoiceType: string
    createdAt: string
    updatedAt: string
  }
  webhookEvents: Array<{
    eventId: string
    eventType: string
    status: string
    payload: unknown
    jobErrors: unknown[]
    jobSteps: unknown[]
    transformedPayload: unknown | null
    invoiceTypeCode: string
    invoiceType: string
    routing?: unknown
    receivedAt: string
    deliveredAt?: string
    failedAt?: string
    failureReason?: string
  }>
  statusHistory: Array<{
    step: string
    status: string
    eventId: string
    eventType?: string
    jobChainId?: string
    agendaJobId?: string | null
    at: string
    error: string | null
    transformedPayload: unknown | null
    invoiceTypeCode: string
    invoiceType: string
  }>
}

// Shared async-export job shape, returned by both the convenience export
// routes (/workflow/invoices/export, /monitoring/failures/export) and the
// generic /export/jobs endpoints.
export type ExportJobStatus = 'queued' | 'processing' | 'completed' | 'failed'

export interface ExportJobSummary {
  exportId: string
  resource: string
  columns: string[]
  period: { from: string; to: string }
  tenantId: string | null
  filters: Record<string, string> | null
  status: ExportJobStatus
  rowCount: number
  byteSize: number
  fileName: string | null
  error: string | null
  downloadUrl: string | null
  startedAt: string | null
  completedAt: string | null
  createdAt: string
}

// GET /v1/export/resources and /v1/export/resources/:resource/columns — the
// column-selection catalog the generic POST /v1/export/ queue endpoint
// validates `columns` against.
export type ExportResource = 'outbound_invoices' | 'monitoring_failures' | 'webhook_events' | 'audit_logs'

export interface ExportColumnDescriptor {
  key: string
  label: string
}

export interface ExportResourceDescriptor {
  resource: ExportResource
  label: string
  description: string
  dateField: string
  tenantScoped: boolean
  columns: ExportColumnDescriptor[]
}

// Body for the generic POST /v1/export/ queue endpoint — lets the caller
// choose exactly which columns to include, unlike the convenience routes
// (/monitoring/failures/export, /workflow/invoices/export) which always use
// the resource's full default column set.
export interface ExportRequestBody {
  resource: ExportResource
  columns: string[]
  from: string
  to: string
  tenantId?: string
  filters?: Record<string, any>
}
