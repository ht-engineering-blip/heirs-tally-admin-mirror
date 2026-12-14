import { getAdminApiClient, getTenantApiClient } from './client';
import type { InvoiceKeyType } from '@/types/invoice-key-config';
import type { OnboardingProfilePayload, BusinessSettingsPayload } from '@/types/tenant-profile';
import type { MappingTemplate } from '@/types/mapping';
import { createExportFlow } from './export-api';

const TENANT_BASE_PATH = '/api/v1/tenants'

export function createTenantApi() {
  const api = getTenantApiClient()
  const exportFlow = createExportFlow(TENANT_BASE_PATH)

  return {
    login: (email: string, password: string) =>
      api.v1.auth.post({ email, password }),

    loginTeamMember: (email: string, password: string) =>
      (api as any).v1.auth['team-member'].post({ email, password }),

    forgotPassword: (email: string) =>
      (api as any).v1.auth['forgot-password'].post({ email }),

    validateResetToken: (token: string) =>
      (api as any).v1.auth['validate-reset-token']({ token }).get(),

    resetPassword: (token: string, password: string) =>{
      return (api as any).v1.auth['reset-password'].post({ token, password })},

    setPassword: (token: string, password: string) =>
      (api as any).v1.auth['set-password'].post(
        { password },
        { headers: { Authorization: `Bearer ${token}` } }
      ),

    getMe: () =>
      api.v1.auth.me.get(),

    getMeWithToken: (token: string) =>
      api.v1.auth.me.get({
        headers: { Authorization: `Bearer ${token}` },
      }),

    // The generated server.d.ts types this as v1.auth.oauth.firs (stale
    // codegen) — the real backend route is /v1/auth/firs-oauth, confirmed
    // against the live OpenAPI docs and a direct request (the old path
    // 404s, this one correctly validates the body).
    firsOAuth: (email: string, password: string, mock = false) =>
      (api as any).v1.auth['firs-oauth'].post({ email, password, mock }),

    updateCredentials: (tenantId: string, certificate: string, publicKey: string) =>
      (api as any).v1.tenants({ tenantId })['credentials'].put({ certificate, publicKey }),

    putFirsCredentials: (tenantId: string, certificate: string, publicKey: string, mock = false) =>
      (api as any).v1.tenants({ tenantId })['firs-credentials'].put({ certificate, publicKey, mock }),

    getOnboarding: (tenantId: string) =>
      api.v1.tenants({ tenantId }).onboarding.get(),

    generateWebhook: (tenantId: string, options?: {
      lifespan?: string;
      invoiceIdKey?: string;
      webhookAuthMode?: string;
      defaultEventType?: string;
    }) =>
      (api as any).v1.tenants({ tenantId }).webhook.generate.post({
        ...(options?.lifespan ? { lifespan: options.lifespan } : {}),
        ...(options?.invoiceIdKey ? { invoiceIdKey: options.invoiceIdKey } : {}),
        ...(options?.webhookAuthMode ? { webhookAuthMode: options.webhookAuthMode } : {}),
        ...(options?.defaultEventType ? { defaultEventType: options.defaultEventType } : {}),
      }),

    getWebhookConfig: (tenantId: string) =>
      (api as any).v1.tenants({ tenantId }).webhook.config.get(),

    updateOnboardingProfile: (tenantId: string, payload: OnboardingProfilePayload) =>
      (api as any).v1.tenants({ tenantId }).onboarding.profile.put(payload),

    getBusinessSettings: (tenantId: string) =>
      (api as any).v1.tenants({ tenantId }).settings.business.get(),

    updateBusinessSettings: (tenantId: string, payload: BusinessSettingsPayload) =>
      (api as any).v1.tenants({ tenantId }).settings.business.put(payload),

    getStates: () => (api as any).v1.invoice.resources.states.get(),

    getLgas: () => (api as any).v1.invoice.resources.lgas.get(),

    // ERP <-> NRS mapping engine — same routes as the admin's x-admin-key
    // calls, auto-scoped to the caller's own tenant via bearer/API-key auth.
    // No tenant_id is sent (confirmed via authorizeAndResolveTargetTenant).
    getNrsSchemas: () =>
      (api as any).v1.workflow.transform['nrs-schemas'].get(),

    // Fetches the currently-active template for this ERP — the tenant's own
    // saved override if one exists, otherwise the platform default
    // (data.is_custom distinguishes the two). 404 means neither exists yet.
    // document_type scopes to a specific document shape (e.g. "CREDIT_NOTE").
    getMapping: (erp: string, documentType?: string) =>
      (api as any).v1.workflow.transform.mapping({ erp }).get({
        query: documentType ? { document_type: documentType } : {},
      }),

    // Bulk variant of getMapping — one call returns all MAPPING_DOCUMENT_TYPES
    // for this ERP (data.mappings[]), each tagged with document_type and a
    // configured boolean instead of a per-type 404. Replaces the 6 parallel
    // getMapping calls the ERP Mapping list page used to make on load.
    getAllMappings: (erp: string) =>
      (api as any).v1.workflow.transform.mapping({ erp }).all.get(),

    generateMapping: (payload: {
      erp: string;
      sample_invoice: any;
      nrs_version?: string;
      base_template?: any;
      custom_prompt?: string;
      custom_config?: any;
      document_type?: string;
    }) => (api as any).v1.workflow.transform.mapping.generate.post(payload),

    testMapping: (payload: { sample_invoice: any; template: MappingTemplate }) =>
      (api as any).v1.workflow.transform.mapping.test.post(payload),

    saveMapping: (payload: { erp: string; sample_invoice: any; template: MappingTemplate; document_type?: string }) =>
      (api as any).v1.workflow.transform.mapping.save.post(payload),

    // Unified key-config endpoint covering all NRS document types — replaces
    // the older invoice-id-key / id-key-map / reference-id-key-map routes.
    getKeyConfig: (tenantId: string, keyType?: InvoiceKeyType) =>
      (api as any).v1.tenants({ tenantId })['key-config'].get({ query: keyType ? { keyType } : {} }),

    updateKeyConfig: (
      tenantId: string,
      payload: { keyType: InvoiceKeyType; idKey: string; referenceIdKey?: string; invoiceNumberKey?: string },
    ) => (api as any).v1.tenants({ tenantId })['key-config'].put(payload),

    // How invoice results, the webhook reply and the ERP push are sent back
    // — "json" (default, unset) or "xml". Everything else (settings, auth,
    // monitoring, exports, admin) always stays JSON regardless of this.
    getResponseFormat: (tenantId: string) =>
      (api as any).v1.tenants({ tenantId }).settings['response-format'].get(),

    updateResponseFormat: (tenantId: string, responseFormat: 'json' | 'xml') =>
      (api as any).v1.tenants({ tenantId }).settings['response-format'].put({ responseFormat }),

    // Was calling a route that doesn't exist anywhere in the backend
    // (/v1/invoicing/:irn/status) — the real endpoint is PATCH
    // /v1/workflow/invoices/outbound/:irn/payment-status, confirmed against
    // transaction-logs.routes.ts. PENDING isn't accepted here — this only
    // moves status forward, never resets it.
    updatePaymentStatus: (irn: string, data: {
      paymentStatus: 'PAID' | 'PARTIAL' | 'OVERDUE' | 'REJECTED';
      paymentDetails?: {
        paymentDate?: string;
        paymentMethod?: string;
        transactionReference?: string;
        amountPaid?: number;
      };
    }) =>
      (api as any).v1.workflow.invoices.outbound({ irn })['payment-status'].patch(data),

    testWebhook: (tenantId: string, testPayload?: Record<string, unknown>, authStrategy?: string) =>
      (api as any).v1.tenants({ tenantId }).webhook.test.post({
        testPayload: testPayload || {},
        ...(authStrategy ? { authStrategy } : {}),
      }),

    completeOnboading: (tenantId: string, activationPayload: Record<string, any>) =>
      api.v1.tenants({ tenantId }).onboarding.patch(activationPayload || {}),

    // Tenant-callable — explicitly marks the webhook/ERP-configuration
    // onboarding step complete. Separate from both webhook generation
    // (which already flips this as a side effect, kept for backward
    // compatibility) and tenant activation (still admin-only via
    // completeOnboading above) — this is the deliberate, idempotent way to
    // set it rather than relying on that inference.
    completeErpConfigurationStep: (tenantId: string) =>
      (api as any).v1.tenants({ tenantId }).onboarding.steps['erp-configuration'].complete.post({}),

    // Invoice endpoints (nested under v1.workflow.invoices)
    getOutboundInvoices: (query?: { status?: string; page?: string; limit?: string; from?: string; to?: string }) =>
      api.v1.workflow.invoices.outbound.get({ query: query || {} }),

    getOutboundInvoice: (irn: string) =>
      api.v1.workflow.invoices.outbound({ irn }).get(),

    getInboundInvoices: (query?: { status?: string; page?: string; limit?: string; from?: string; to?: string; paymentStatus?: string }) =>
      api.v1.workflow.invoices.inbound.get({ query: query || {} }),

    getInboundInvoice: (irn: string) =>
      api.v1.workflow.invoices.inbound({ irn }).get(),

    getInvoices: (query?: { page?: string; limit?: string; type?: string; status?: string; paymentStatus?: string; search?: string; from?: string; to?: string }) =>
      (api as any).v1.workflow.invoices.get({ query: query || {} }),

    exportFlow,

    getInvoiceMetrics: () =>
      (api as any).v1.workflow.invoices.metrics.get(),

    requestEmailChange: (tenantId: string, newEmail: string, currentPassword?: string) =>
      (api as any).v1.tenants({ tenantId }).settings.email['request-change'].post({ newEmail, ...(currentPassword && { currentPassword }) }),

    verifyEmailChange: (tenantId: string, token: string) =>
      (api as any).v1.tenants({ tenantId }).settings.email.verify.post({ _u: token }),

    getWebhookEvents: (query?: { page?: string; limit?: string; status?: string; eventType?: string; irn?: string; search?: string }) =>
      (api as any).v1.webhook.events.get({ query: query || {} }),

    getWebhookEvent: (eventId: string) =>
      (api as any).v1.webhook.events[eventId].get(),

    resendOutboundInvoice: (irn: string) =>
      api.v1.workflow.invoices.outbound({ irn }).resend.post({}),

    retryFromStep: (irn: string, fromStep: string) =>
      api.v1.workflow.invoices.outbound({ irn })['retry-from-step'].post({ fromStep }),

    // Dedicated on-demand ERP resync (PR #345) — unlike retry-from-step with
    // fromStep "sync_erp", this works whether the last ERP sync failed or
    // succeeded, and rejects invoices that haven't finished FIRS processing
    // rather than ones that have.
    syncInvoiceToErp: (irn: string) =>
      (api as any).v1.workflow.invoices.outbound({ irn })['sync-erp'].post({}),

    // Event routing
    getEventRouting: (tenantId: string) => {
      const adminApi = getAdminApiClient()
      return (adminApi as any).v1.admin.tenants[tenantId]['event-routing'].get()
    },

    // ERP Sync endpoints
    getErpSyncConfig: (tenantId: string) =>
      api.v1.tenants({ tenantId })['erp-sync'].get(),

    saveErpSyncConfig: (tenantId: string, config: {
      name: string;
      enabled: boolean;
      method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
      baseUrl: string;
      endpoint: string;
      description?: string;
      headers?: Record<string, string>;
      queryParams?: Record<string, string>;
      bodyTemplate?: string;
      authentication?: {
        type: 'none' | 'basic' | 'bearer' | 'api-key' | 'oauth2';
        token?: string;
        username?: string;
        password?: string;
        apiKeyName?: string;
        apiKeyValue?: string;
        apiKeyLocation?: 'header' | 'query';
      };
      timeout?: number;
      retryConfig?: { maxRetries: number; retryDelay: number; retryOn?: number[] };
      responseMapping?: Record<string, string>;
    }) =>
      api.v1.tenants({ tenantId })['erp-sync'].put(config),

    // Inbound ERP sync — same config shape as outbound, tells the middleware
    // which ERP API call creates a received invoice (bill/payable) in the
    // customer's ERP once an inbound invoice reaches SYNCED_TO_ERP.
    getInboundErpSyncConfig: (tenantId: string) =>
      (api as any).v1.tenants({ tenantId })['erp-sync'].inbound.get(),

    saveInboundErpSyncConfig: (tenantId: string, config: {
      name: string;
      enabled: boolean;
      method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
      baseUrl: string;
      endpoint: string;
      description?: string;
      headers?: Record<string, string>;
      queryParams?: Record<string, string>;
      bodyTemplate?: string;
      authentication?: {
        type: 'none' | 'basic' | 'bearer' | 'api-key' | 'oauth2';
        token?: string;
        username?: string;
        password?: string;
        apiKeyName?: string;
        apiKeyValue?: string;
        apiKeyLocation?: 'header' | 'query';
      };
      timeout?: number;
    }) =>
      (api as any).v1.tenants({ tenantId })['erp-sync'].inbound.put(config),

    // Acknowledges receipt of an inbound invoice to FIRS. Most invoices are
    // already auto-acknowledged on download — this is the manual fallback.
    acknowledgeInvoice: (irn: string, message?: string) =>
      (api as any).v1.invoicing.acknowledge.post({ irn, ...(message ? { message } : {}) }),

    // Payment/rejection update for inbound invoices — distinct from
    // updatePaymentStatus above, which only targets outbound invoices.
    updateInboundInvoiceStatus: (irn: string, data: {
      status: 'PAID' | 'REJECTED';
      paymentDate?: string;
      paymentAmount?: number;
      paymentReference?: string;
      rejectionReason?: string;
    }) =>
      (api as any).v1.invoicing({ irn }).status.patch(data),

    // Sandbox / Workflow endpoints
    sandboxTransform: (invoice: any, sourceType?: string) =>
      api.v1.workflow.transform.post({ invoice, source_type: sourceType }),

    sandboxOutbound: () =>
      api.v1.workflow.outbound.post({}),

    sandboxInbound: () =>
      api.v1.workflow.inbound.post({}),

    // Team management endpoints
    getTeamMembers: (tenantId: string, query?: { status?: string; page?: string; limit?: string; role?: string }) =>
      api.v1.tenants({ tenantId }).team.get({ query: query || {} }),

    getTeamMember: (tenantId: string, userId: string) =>
      api.v1.tenants({ tenantId }).team({ userId }).get(),

    inviteTeamMember: (tenantId: string, data: {
      email: string;
      role: 'admin' | 'member' | 'viewer' | string;
      firstName: string;
      lastName: string;
      permissions?: string[];
    }) =>
      api.v1.tenants({ tenantId }).team.post(data),

    updateTeamMember: (tenantId: string, userId: string, data: {
      role?: 'admin' | 'member' | 'viewer';
      status?: 'active' | 'suspended';
      firstName?: string;
      lastName?: string;
      permissions?: string[];
    }) =>
      api.v1.tenants({ tenantId }).team({ userId }).patch(data),

    removeTeamMember: (tenantId: string, userId: string) =>
      api.v1.tenants({ tenantId }).team({ userId }).delete(),

    resendInvite: (tenantId: string, userId: string) =>
      api.v1.tenants({ tenantId }).team({ userId })['resend-invite'].post({}),

    // API Key management
    getApiKeys: (tenantId: string) =>
      api.v1.tenants({ tenantId })['api-keys'].get(),

    createApiKey: (tenantId: string, data: {
      name: string;
      scopes?: string[];
      expiresInDays?: number;
    }) =>
      api.v1.tenants({ tenantId })['api-keys'].post(data),

    rotateApiKey: (tenantId: string, keyId: string, data?: {
      reason?: string;
      sendEmail?: boolean;
    }) =>
      api.v1.tenants({ tenantId })['api-keys']({ keyId }).rotate.post(data || {}),

    revokeApiKey: (tenantId: string, keyId: string, reason?: string) =>
      api.v1.tenants({ tenantId })['api-keys']({ keyId }).delete({ reason }),

    // Tenant profile update
    updateTenant: (tenantId: string, data: {
      businessName?: string;
      contactEmail?: string;
      contactPhone?: string;
      erpSystem?: string;
      webhookUrl?: string;
      webhookEnabled?: boolean;
      features?: { autoFix?: boolean; maxRetries?: number; qrCodeGeneration?: boolean };
      limits?: { monthlyInvoiceLimit?: number; apiRateLimit?: number };
      metadata?: Record<string, any>;
    }) =>
      api.v1.tenants({ tenantId }).patch(data),

    // Workflow-failure alert recipients — who gets emailed when this
    // tenant's invoice processing fails (docs/platform-admin-and-monitoring-api-contract.md §4).
    getWorkflowFailureRecipients: (tenantId: string) =>
      (api as any).v1.tenants({ tenantId })['workflow-failure-recipients'].get(),

    updateWorkflowFailureRecipients: (tenantId: string, recipients: string[]) =>
      (api as any).v1.tenants({ tenantId })['workflow-failure-recipients'].put({ recipients }),

    // Tenant sandbox flow tests — the same generated-invoice flow-test engine
    // as the platform admin's own /admin/flow-tests, scoped to the caller's
    // own account (never sends tenantId). Reading is open to any team
    // member; running/changing needs owner/admin or an API key.
    getSandboxFlowTests: () => (api as any).v1.workflow.sandbox['flow-tests'].get(),

    getSandboxFlowTestMode: () => (api as any).v1.workflow.sandbox['flow-tests'].mode.get(),

    createSandboxFlowTest: (payload: { name: string; eventType: string; lineCount: number; enabled?: boolean }) =>
      (api as any).v1.workflow.sandbox['flow-tests'].post(payload),

    previewSandboxFlowTest: (payload: { eventType: string; lineCount: number }) =>
      (api as any).v1.workflow.sandbox['flow-tests'].preview.post(payload),

    trySandboxFlowTest: (payload: { eventType: string; lineCount: number }) =>
      (api as any).v1.workflow.sandbox['flow-tests'].try.post(payload),

    patchSandboxFlowTest: (
      id: string,
      payload: Partial<{ name: string; eventType: string; lineCount: number; enabled: boolean }>,
    ) => (api as any).v1.workflow.sandbox['flow-tests']({ id }).patch(payload),

    runAllSandboxFlowTests: () => (api as any).v1.workflow.sandbox['flow-tests'].run.post({}),

    runSandboxFlowTest: (id: string) => (api as any).v1.workflow.sandbox['flow-tests']({ id }).run.post({}),

    getSandboxFlowTestRuns: (query?: { testId?: string; outcome?: string; page?: number; limit?: number }) =>
      (api as any).v1.workflow.sandbox['flow-tests'].runs.get({ query: query || {} }),
  }
}
