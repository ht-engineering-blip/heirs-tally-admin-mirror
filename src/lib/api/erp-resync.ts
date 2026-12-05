// Shared with the tenant and admin transaction log pages for the "Resend to
// ERP" action — POST /v1/workflow/invoices/outbound/:irn/sync-erp. Mirrors
// the backend integration guide (e-invoice-middleware PR #345,
// transaction-logs.routes.ts + erp-resync.util.ts) exactly: the two 409s
// share a status code, so they're told apart by their error text.

export type ResendToErpFailure =
  | "forbidden"
  | "not_found"
  | "erp_sync_disabled"
  | "not_processed"
  | "unknown";

export interface ResendToErpResult {
  irn: string;
  status: string;
  previousSyncFailed: boolean;
  jobChainId: string;
}

const ERP_SYNC_DISABLED_TEXT = "ERP sync is not configured or enabled";
const NOT_PROCESSED_TEXT = "has not finished FIRS processing";

export function classifyResendToErpError(
  statusCode: number | undefined,
  errorText: string | undefined,
): ResendToErpFailure {
  if (statusCode === 403) return "forbidden";
  if (statusCode === 404) return "not_found";
  if (statusCode === 409 && errorText?.includes(ERP_SYNC_DISABLED_TEXT)) return "erp_sync_disabled";
  if (statusCode === 409 && errorText?.includes(NOT_PROCESSED_TEXT)) return "not_processed";
  return "unknown";
}

export const RESEND_TO_ERP_ERROR_MESSAGES: Record<ResendToErpFailure, string> = {
  forbidden: "Only tenant owners and admins can resend to the ERP.",
  not_found: "We couldn't find this invoice.",
  erp_sync_disabled: "ERP sync isn't set up for this business. Turn it on in ERP settings first.",
  not_processed: "This invoice hasn't finished processing yet.",
  unknown: "Couldn't schedule the resend. Try again.",
};

interface PolledInvoice {
  webhookEvents?: Array<{ eventType?: string; status?: string; receivedAt?: string }>;
  lastJobError?: { action?: string; error?: string } | null;
}

export type PollErpResyncOutcome =
  | { outcome: "delivered" }
  | { outcome: "failed"; error?: string }
  | { outcome: "timeout" };

/**
 * Polls an outbound invoice every 3s (up to 60s) for the newest "erp.resync"
 * webhook event's terminal status. The sync-erp response has no event id to
 * look up directly, so this is how the backend guide says to track it.
 */
export async function pollErpResyncResult(
  fetchInvoice: () => Promise<PolledInvoice | null>,
  isStale: () => boolean,
): Promise<PollErpResyncOutcome> {
  const MAX_ATTEMPTS = 20;
  const INTERVAL_MS = 3000;

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, INTERVAL_MS));
    if (isStale()) return { outcome: "timeout" };

    const invoice = await fetchInvoice();
    if (!invoice || isStale()) continue;

    const resyncEvents = (invoice.webhookEvents || []).filter(
      (e) => e.eventType === "erp.resync",
    );
    const latest = [...resyncEvents].sort(
      (a, b) => new Date(b.receivedAt || 0).getTime() - new Date(a.receivedAt || 0).getTime(),
    )[0];

    if (latest?.status === "delivered") return { outcome: "delivered" };
    if (latest?.status === "failed") {
      return { outcome: "failed", error: invoice.lastJobError?.error };
    }
  }

  return { outcome: "timeout" };
}
