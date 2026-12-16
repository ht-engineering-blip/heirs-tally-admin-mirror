"use client";

import Link from "next/link";
import {
  Column,
  DataTable,
  FilterOption,
  StatusBadge,
  FriendlyErrorBlock,
  ServiceIdMissingBanner,
  TemplateWarningsList,
} from "@/components/shared";
import { humanizeInvoiceError, humanizeValidationErrorEntry } from "@/lib/errors/friendly-invoice-error";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { usePersistedTab } from "@/hooks/use-persisted-tab";
import { usePermissions } from "@/hooks/use-permissions";
import { useRealtimeAdminInvoices } from "@/hooks/use-realtime-admin-invoices";
import { getAdminApiClient } from "@/lib/api/client";
import { createExportFlow, defaultExportRange } from "@/lib/api/export-api";
import {
  classifyResendToErpError,
  pollErpResyncResult,
  RESEND_TO_ERP_ERROR_MESSAGES,
  type ResendToErpResult,
} from "@/lib/api/erp-resync";
import { ExportDialog } from "@/components/shared/ExportDialog";
import { cn } from "@/lib/utils";
import { format } from "date-fns";
import {

  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle,
  Clock,
  Copy,
  CreditCard,
  Download,
  Eye,
  FileText,
  Info,
  Package,
  QrCode,
  RefreshCw,
  Send,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  Invoice,
  PaymentStatus,
} from "../../../app/dashboard/transactions/page";

const PAGE_SIZE = 10;

const exportFlow = createExportFlow("/api/v1/admin");

// Matches the backend's WorkflowAction enum (workflow/jobs/types.ts) and its
// reference catalog (admin/routes/reference.routes.ts WORKFLOW_ACTIONS,
// served live at GET /admin/config/reference/workflow-actions) — these are
// the only values the retry-from-step endpoint's ACTION_TO_JOB map
// recognizes. Credit/debit notes run a genuinely different pipeline:
// process-credit-note.job.ts and complete-credit-note.job.ts replace
// transform/complete_outbound (confirmed against those job files directly —
// both update the exact same workflowState flags, so `stateKey` still
// applies uniformly across both variants). `stateKey` null means the step
// has a real job but no dedicated flag — the backend's own auto-detect
// skips straight from "signed" to checking "transmitted", so it never picks
// generate_irn/confirm_invoice_status as a restart point either; they only
// run as part of a chain resumed from an earlier step.
// Descriptions are the backend's own wording, from WORKFLOW_ACTIONS in
// admin/routes/reference.routes.ts (also served live at GET
// /admin/config/reference/workflow-actions) — not paraphrased, so they stay
// accurate if that catalog's wording changes.
const STANDARD_RETRY_STEPS: { value: string; label: string; stateKey: string | null; description: string }[] = [
  { value: "transform", label: "Transform", stateKey: "transformed", description: "Transform the ERP invoice payload into FIRS UBL format." },
  { value: "validate", label: "Validate", stateKey: "validated", description: "Validate the transformed invoice against FIRS schema and business rules." },
  { value: "sign", label: "Sign", stateKey: "signed", description: "Digitally sign the validated invoice using tenant FIRS credentials." },
  { value: "generate_irn", label: "Generate IRN", stateKey: null, description: "Generate an Invoice Reference Number (IRN) for the invoice." },
  { value: "transmit", label: "Transmit", stateKey: "transmitted", description: "Transmit the signed invoice to the FIRS API." },
  { value: "confirm_invoice_status", label: "Confirm Invoice Status", stateKey: null, description: "Query FIRS to confirm the current status of a transmitted invoice." },
  { value: "complete_outbound", label: "Complete Outbound", stateKey: "delivered", description: "Run the full pipeline — Transform → Validate → Sign → Transmit — in one call." },
  { value: "sync_erp", label: "Sync to ERP", stateKey: null, description: "Push processed invoice data back to the tenant ERP using the configured sync endpoint and Handlebars body template." },
];

const NOTE_RETRY_STEPS: { value: string; label: string; stateKey: string | null; description: string }[] = [
  { value: "process_credit_note", label: "Process Credit/Debit Note", stateKey: "transformed", description: "Fetch the original invoice this note adjusts and build the note's payload from it." },
  { value: "validate", label: "Validate", stateKey: "validated", description: "Validate the transformed invoice against FIRS schema and business rules." },
  { value: "sign", label: "Sign", stateKey: "signed", description: "Digitally sign the validated invoice using tenant FIRS credentials." },
  { value: "generate_irn", label: "Generate IRN", stateKey: null, description: "Generate an Invoice Reference Number (IRN) for the invoice." },
  { value: "transmit", label: "Transmit", stateKey: "transmitted", description: "Transmit the signed invoice to the FIRS API." },
  { value: "confirm_invoice_status", label: "Confirm Invoice Status", stateKey: null, description: "Query FIRS to confirm the current status of a transmitted invoice." },
  { value: "complete_credit_note", label: "Complete Credit/Debit Note", stateKey: "delivered", description: "Run the full pipeline — Resolve & Transform → Validate → Sign → Transmit → Deliver — in one call." },
  { value: "sync_erp", label: "Sync to ERP", stateKey: null, description: "Push processed invoice data back to the tenant ERP using the configured sync endpoint and Handlebars body template." },
];

// invoiceType is the human label the backend derives from invoice_type_code
// via resolveInvoiceTypeDisplay (invoice-type.ts) — "Credit Note" (380) or
// "Debit Note" (384). Debit notes reuse the credit-note pipeline; there's no
// separate process_debit_note job (confirmed: credit-note-pipeline.helper.ts
// handles both).
function isNoteInvoice(invoiceType: string | null | undefined): boolean {
  return /credit note|debit note/i.test(invoiceType || "");
}

// workflowSteps carries the invoice's own pipeline, in chain order — as of
// PR #414 the backend sends it as an ordered { step: boolean } map (each
// step mapped to whether it already completed) rather than a plain
// string[]; this normalizes either shape down to just the ordered step
// names, since that's all the step-list builders below need.
function workflowStepNames(
  workflowSteps: string[] | Record<string, boolean> | null | undefined,
): string[] | null {
  if (!workflowSteps) return null;
  const names = Array.isArray(workflowSteps) ? workflowSteps : Object.keys(workflowSteps);
  return names.length > 0 ? names : null;
}

// Restricts the full standard/note step catalog down to the steps this
// invoice's own pipeline actually runs (workflowSteps, from PR #370 —
// null/missing means the backend couldn't tell, so keep offering every
// step). sync_erp is kept even when it's outside workflowSteps if that's
// what the invoice last failed on, since an ERP sync-back retry is always
// valid regardless of pipeline shape.
function getRetryStepOptions(
  invoiceType: string | null | undefined,
  workflowSteps?: string[] | Record<string, boolean> | null,
  lastJobErrorAction?: string | null,
) {
  const all = isNoteInvoice(invoiceType) ? NOTE_RETRY_STEPS : STANDARD_RETRY_STEPS;
  const stepNames = workflowStepNames(workflowSteps);
  if (!stepNames) return all;
  const allowed = new Set(stepNames);
  if (lastJobErrorAction === "sync_erp") allowed.add("sync_erp");
  return all.filter((step) => allowed.has(step.value));
}

// Mirrors the backend's own restart-point detection (retry-from-step route)
// exactly, so the dialog defaults to whatever the server would've picked
// automatically if we sent no fromStep at all — the dropdown still lets the
// user override it (e.g. to deliberately re-run an already-completed step),
// but the default reflects where this specific invoice actually got to,
// not a one-size-fits-all guess. Scoped to `options` (the invoice's own
// allowed steps) so it never lands on a step outside this invoice's actual
// pipeline.
function computeDefaultRetryStep(
  workflowState: any,
  invoiceType: string | null | undefined,
  options: { value: string; stateKey: string | null }[],
): string {
  for (const step of options) {
    if (step.stateKey && !workflowState?.[step.stateKey]) return step.value;
  }
  return options[options.length - 1]?.value ?? (isNoteInvoice(invoiceType) ? "process_credit_note" : "transform");
}

// The exact step a FAILED invoice broke on (lastJobError.action) is a more
// precise signal than re-deriving it from workflowState flags, so it wins
// when present and recognized for this invoice's actual pipeline —
// otherwise fall back to the same auto-detection the backend itself would do.
function resolveRetryStep(
  lastJobErrorAction: string | null | undefined,
  workflowState: any,
  invoiceType: string | null | undefined,
  workflowSteps?: string[] | Record<string, boolean> | null,
): string {
  const options = getRetryStepOptions(invoiceType, workflowSteps, lastJobErrorAction);
  const validValues = new Set(options.map((s) => s.value));
  if (lastJobErrorAction && validValues.has(lastJobErrorAction)) return lastJobErrorAction;
  return computeDefaultRetryStep(workflowState, invoiceType, options);
}

// Outbound Workflow Progress row — built from workflowSteps (the invoice's
// own pipeline) rather than a hard-coded Transform→Deliver list, so a
// tenant routed e.g. straight to Validate→Sign→Transmit doesn't show
// Transformed/Delivered stops it never runs. Falls back to the full
// pipeline when workflowSteps is null/missing (backend couldn't tell).
const OUTBOUND_PROGRESS_STEPS: { action: string; stateKey: string; label: string }[] = [
  { action: "transform", stateKey: "transformed", label: "Transformed" },
  { action: "validate", stateKey: "validated", label: "Validated" },
  { action: "sign", stateKey: "signed", label: "Signed" },
  { action: "transmit", stateKey: "transmitted", label: "Transmitted" },
];
const DELIVERED_ACTIONS = new Set(["complete_outbound", "complete_credit_note"]);

function getOutboundProgressSteps(
  workflowSteps: string[] | Record<string, boolean> | null | undefined,
): { stateKey: string; label: string }[] {
  const stepNames = workflowStepNames(workflowSteps);
  if (!stepNames) {
    return [
      ...OUTBOUND_PROGRESS_STEPS.map(({ stateKey, label }) => ({ stateKey, label })),
      { stateKey: "delivered", label: "Delivered" },
    ];
  }
  const stepSet = new Set(stepNames);
  const steps = OUTBOUND_PROGRESS_STEPS.filter((s) => stepSet.has(s.action)).map(
    ({ stateKey, label }) => ({ stateKey, label }),
  );
  if (stepNames.some((s) => DELIVERED_ACTIONS.has(s))) {
    steps.push({ stateKey: "delivered", label: "Delivered" });
  }
  return steps;
}

const INBOUND_WORKFLOW_STEP_MAP = [
  { stateKey: "downloaded", label: "Downloaded" },
  { stateKey: "acknowledged", label: "Acknowledged" },
  { stateKey: "notified", label: "Notified" },
  { stateKey: "synced", label: "Synced" },
  { stateKey: "paymentUpdated", label: "Payment Updated" },
];

const OUTBOUND_STATUS_OPTIONS = [
  { value: "CREATED", label: "Created" },
  { value: "VALIDATED", label: "Validated" },
  { value: "SIGNED", label: "Signed" },
  { value: "TRANSMITTED", label: "Transmitted" },
  { value: "DELIVERED", label: "Delivered" },
  { value: "FAILED", label: "Failed" },
  { value: "TRANSMISSION_FAILED", label: "Transmission Failed" },
  { value: "PAID", label: "Paid" },
  { value: "REJECTED", label: "Rejected" },
  { value: "CANCELED", label: "Canceled" },
];

const INBOUND_STATUS_OPTIONS = [
  { value: "ACKNOWLEDGED", label: "Acknowledged" },
  { value: "DOWNLOADED", label: "Downloaded" },
  { value: "SYNCED_TO_ERP", label: "Synced to ERP" },
  { value: "FAILED", label: "Failed" },
  { value: "PAID", label: "Paid" },
  { value: "REJECTED", label: "Rejected" },
  { value: "CANCELED", label: "Canceled" },
];

const ALL_STATUS_OPTIONS = [
  { value: "CREATED", label: "Created" },
  { value: "VALIDATED", label: "Validated" },
  { value: "SIGNED", label: "Signed" },
  { value: "TRANSMITTED", label: "Transmitted" },
  { value: "DELIVERED", label: "Delivered" },
  { value: "FAILED", label: "Failed" },
  { value: "TRANSMISSION_FAILED", label: "Transmission Failed" },
  { value: "ACKNOWLEDGED", label: "Acknowledged" },
  { value: "DOWNLOADED", label: "Downloaded" },
  { value: "SYNCED_TO_ERP", label: "Synced to ERP" },
  { value: "PAID", label: "Paid" },
  { value: "REJECTED", label: "Rejected" },
  { value: "CANCELED", label: "Canceled" },
];

export default function AdminTransactionLogs() {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(PAGE_SIZE);
  const [total, setTotal] = useState(0);
  const [statsData, setStatsData] = useState({
    total: 0,
    outbound: 0,
    inbound: 0,
    pending: 0,
  });
  const [searchQuery, setSearchQuery] = useState("");
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [activeTab, setActiveTab] = usePersistedTab("all");
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const abortRef = useRef<AbortController | null>(null);
  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const transactionFilters: FilterOption[] = useMemo(() => {
    const statusOptions =
      activeTab === "outbound" ? OUTBOUND_STATUS_OPTIONS
      : activeTab === "inbound" ? INBOUND_STATUS_OPTIONS
      : ALL_STATUS_OPTIONS;
    return [
      {
        key: "status",
        label: "Status",
        options: [{ value: "all", label: "All Invoice Statuses" }, ...statusOptions],
      },
    ];
  }, [activeTab]);

  // Modal states
  const [showDetailModal, setShowDetailModal] = useState(false);
  const [showResendDialog, setShowResendDialog] = useState(false);
  const [showResendErpDialog, setShowResendErpDialog] = useState(false);
  const [resendingToErp, setResendingToErp] = useState(false);
  // IRN of the invoice currently being polled for its ERP resync outcome —
  // separate from resendingToErp (which only covers the initial POST) so the
  // button stays disabled for that specific invoice until the poll settles.
  const [resendErpPollingIrn, setResendErpPollingIrn] = useState<string | null>(null);
  const resendErpPollTokenRef = useRef(0);
  const [showRetryDialog, setShowRetryDialog] = useState(false);
  const [retryStep, setRetryStep] = useState<string>("validate");
  const [retrying, setRetrying] = useState(false);
  const [showRepairDialog, setShowRepairDialog] = useState(false);
  const [repairing, setRepairing] = useState(false);
  const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [invoiceDetails, setInvoiceDetails] = useState<any>(null);
  const [eventRoutes, setEventRoutes] = useState<any[]>([]);
  const [resending, setResending] = useState(false);

  // Payment status update
  const [showPaymentStatusDialog, setShowPaymentStatusDialog] = useState(false);
  const [updatingPaymentStatus, setUpdatingPaymentStatus] = useState(false);
  const [paymentStatusForm, setPaymentStatusForm] = useState({
    status: "PAID" as PaymentStatus,
    paymentDate: "",
    paymentMethod: "",
    amountPaid: "",
    transactionReference: "",
  });
  const [acknowledgingIrn, setAcknowledgingIrn] = useState<string | null>(null);
  // Inbound-specific payment/rejection fields — distinct shape from
  // paymentStatusForm above (status is only PAID/REJECTED, plus
  // rejectionReason instead of paymentMethod).
  const [inboundStatusForm, setInboundStatusForm] = useState({
    status: "PAID" as "PAID" | "REJECTED",
    paymentDate: "",
    paymentAmount: "",
    paymentReference: "",
    rejectionReason: "",
  });

  const [exportDialogOpen, setExportDialogOpen] = useState(false);
  const exportRange = defaultExportRange();

  const fetchInvoices = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsLoading(true);
    try {
      const api = getAdminApiClient();

      const response = await (api as any).v1.workflow.invoices.get({
        query: {
          page: page.toString(),
          limit: pageSize.toString(),
          ...(activeTab !== "all" && { type: activeTab }),
          ...(filters.status &&
            filters.status !== "all" && { status: filters.status }),
          ...(searchQuery && { search: searchQuery }),
        },
      });

      if (controller.signal.aborted) return;

      if (response.error) {
        toast.error("Failed to load transactions. Please try refreshing.");
        return;
      }

      const data = ((response.data as any)?.data as any[]) ?? [];
      const meta = (response.data as any)?.meta;
      const pagination = (response.data as any)?.pagination;

      const mapped: Invoice[] = data.map((invoice: any) => ({
        id: invoice.irn,
        irn: invoice.irn,
        invoiceNumber: invoice.invoiceNumber ?? null,
        invoiceType: invoice.invoiceType ?? null,
        type: (invoice.type || "outbound") as "inbound" | "outbound",
        tenantId: invoice.tenantId,
        tenantName: invoice.tenantName,
        status: invoice.status,
        lastJobError: {
          action: invoice.lastJobError?.action,
          error: invoice.lastJobError?.error,
          failedAt: invoice.lastJobError?.failedAt,
        },
        paymentStatus: invoice?.paymentStatus,
        totalAmount: invoice.totalAmount || 0,
        currency: invoice.currency || "NGN",
        customerName: invoice.customerName,
        supplierName: invoice.supplierName,
        supplierTIN: invoice.supplierTIN,
        issueDate: invoice.issueDate || invoice.createdAt,
        dueDate: invoice.dueDate,
        receivedAt: invoice.receivedAt,
        createdAt: invoice.createdAt,
        updatedAt: invoice.updatedAt,
        workflowState: invoice.workflowState,
        workflowSteps: invoice.workflowSteps ?? null,
        workflowStepsSource: invoice.workflowStepsSource ?? null,
        qrCode: invoice.qrCode,
        erpSystem: invoice.erp,
        erp: invoice.erp,
      }));

      const outboundCount = meta?.countsByType?.outbound ?? 0;
      const inboundCount = meta?.countsByType?.inbound ?? 0;

      setInvoices(mapped);
      setTotal(pagination?.total ?? mapped.length);
      setStatsData({
        total: outboundCount + inboundCount,
        outbound: outboundCount,
        inbound: inboundCount,
        pending: mapped.filter((i) => i.status?.toLowerCase() === "pending")
          .length,
      });
    } catch (error: any) {
      if (!controller.signal.aborted) {
        toast.error(error?.message || "Failed to load transactions");
      }
    } finally {
      if (!controller.signal.aborted) {
        setIsLoading(false);
      }
    }
  }, [page, pageSize, searchQuery, filters, activeTab]);

  // Re-fetch when params or manual refresh trigger changes; abort on cleanup
  useEffect(() => {
    fetchInvoices();
    return () => {
      abortRef.current?.abort();
    };
  }, [fetchInvoices, refreshTrigger]);

  // Auto-refresh every 15 minutes
  useEffect(() => {
    const interval = setInterval(
      () => {
        setRefreshTrigger((n) => n + 1);
      },
      15 * 60 * 1000,
    );
    return () => clearInterval(interval);
  }, []);

  const fetchInvoiceDetails = async (invoice: Invoice) => {
    setDetailLoading(true);
    setDetailError(null);
    setInvoiceDetails(null);
    try {
      const api = getAdminApiClient();
      if (invoice.type === "outbound") {
        const response = await api.v1.workflow.invoices
          .outbound({ irn: invoice.irn })
          .get();
        if (response.error) {
          setDetailError(
            (response.error as any)?.value?.error || "Failed to fetch invoice details",
          );
        } else if (response.data?.data) {
          const data = response.data.data;

          // Fetch current event routing config to compare against webhook event types
          let fetchedRoutes: any[] = [];
          const tenantId = invoice.tenantId || data.invoice?.tenantId;
          if (tenantId) {
            try {
              const routesRes = await (api as any).v1.admin.tenants[tenantId][
                "event-routing"
              ].get();
              if (!routesRes.error && routesRes.data?.data?.routes) {
                fetchedRoutes = routesRes.data.data.routes;
              }
            } catch {
              /* non-critical */
            }
          }
          setEventRoutes(fetchedRoutes);
          setInvoices((prev) =>
            prev.map((inv) => {
              if (inv.irn === invoice.irn) {
                const qrCode = data.invoice?.qrCode
                  ? typeof data.invoice.qrCode === "string"
                    ? data.invoice.qrCode
                    : String(data.invoice.qrCode)
                  : inv.qrCode;
                return {
                  ...inv,
                  qrCode,
                  hasRoutingError: hasUnroutedWebhookEvent(
                    data.webhookEvents,
                    fetchedRoutes,
                    data.invoice?.status,
                  ),
                };
              }
              return inv;
            }),
          );
          setInvoiceDetails(data);
        }
      } else {
        setEventRoutes([]);
        const response = await api.v1.workflow.invoices
          .inbound({ irn: invoice.irn })
          .get();
        if (response.error) {
          setDetailError(
            (response.error as any)?.value?.error || "Failed to fetch invoice details",
          );
        } else if (response.data?.data) {
          setInvoiceDetails(response.data.data);
        }
      }
    } catch (error: any) {
      setDetailError(error?.message || "Failed to fetch invoice details");
    } finally {
      setDetailLoading(false);
    }
  };

  // Realtime invoice/workflow events across all tenants — refresh the list
  // on change, and refetch the open detail view when it's the invoice that
  // changed, so this screen doesn't rely solely on the 15-minute
  // auto-refresh above. Gated on the monitoring permission since the
  // backend 403s the socket for admins without it. A single invoice fires
  // this event once per workflow step, and this view sees it across every
  // tenant, so a burst of activity could otherwise trigger a full table
  // refetch per event, back-to-back — debounce coalesces a burst into one
  // refetch shortly after it quiets down.
  const { hasPermission } = usePermissions();
  const selectedInvoiceRef = useRef(selectedInvoice);
  selectedInvoiceRef.current = selectedInvoice;
  const realtimeRefreshDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    return () => {
      if (realtimeRefreshDebounceRef.current) clearTimeout(realtimeRefreshDebounceRef.current);
    };
  }, []);
  useRealtimeAdminInvoices({
    enabled: hasPermission("monitoring:read"),
    onInvoiceStatusChanged: (event) => {
      if (realtimeRefreshDebounceRef.current) clearTimeout(realtimeRefreshDebounceRef.current);
      realtimeRefreshDebounceRef.current = setTimeout(() => {
        setRefreshTrigger((n) => n + 1);
      }, 1500);
      const current = selectedInvoiceRef.current;
      if (current && current.irn === event.data.irn) {
        fetchInvoiceDetails(current);
      }
    },
  });

  const handleViewDetails = (invoice: Invoice) => {
    setSelectedInvoice(invoice);
    setInvoiceDetails(null);
    setDetailError(null);
    setShowDetailModal(true);
    fetchInvoiceDetails(invoice);
  };

  const handleResend = async () => {
    if (!selectedInvoice || selectedInvoice.type !== "outbound") return;
    setResending(true);
    try {
      const api = getAdminApiClient();
      const response = await api.v1.workflow.invoices
        .outbound({ irn: selectedInvoice.irn })
        .resend.post({});
      if (response.error) {
        toast.error(
          (response.error as any)?.value?.error || "Failed to resend invoice",
        );
      } else {
        toast.success("Invoice queued for resend");
        setShowResendDialog(false);
        setSelectedInvoice(null);
        setRefreshTrigger((n) => n + 1);
      }
    } catch (error: any) {
      toast.error(error?.message || "Failed to resend invoice");
    } finally {
      setResending(false);
    }
  };

  const handleRetryFromStep = async () => {
    if (!selectedInvoice || selectedInvoice.type !== "outbound") return;
    setRetrying(true);
    try {
      const api = getAdminApiClient();
      const response = await api.v1.workflow.invoices
        .outbound({ irn: selectedInvoice.irn })
        ["retry-from-step"].post({ fromStep: retryStep });
      if (response.error) {
        toast.error(
          (response.error as any)?.value?.error || "Failed to retry invoice",
        );
      } else {
        toast.success(`Invoice queued to retry from ${retryStep}`);
        setShowRetryDialog(false);
        setSelectedInvoice(null);
        setRefreshTrigger((n) => n + 1);
      }
    } catch (error: any) {
      toast.error(error?.message || "Failed to retry invoice");
    } finally {
      setRetrying(false);
    }
  };

  // Manual, on-demand re-send to the ERP for an already-delivered invoice —
  // separate from the automatic send that happens as part of the normal
  // workflow. Uses the dedicated POST .../outbound/:irn/sync-erp endpoint
  // (PR #345), not retry-from-step: that route 400s on delivered invoices
  // and only accepts fromStep "sync_erp" after a recorded sync failure, so
  // it can't do an unconditional on-demand resend.
  const handleResendToErp = async () => {
    if (!selectedInvoice || selectedInvoice.type !== "outbound") return;
    const irn = selectedInvoice.irn;
    setResendingToErp(true);
    try {
      const api = getAdminApiClient();
      const response = await (api as any).v1.workflow.invoices
        .outbound({ irn })
        ["sync-erp"].post({});

      if (response.error) {
        const statusCode = (response.error as any)?.status ?? (response as any)?.status;
        const errorText = (response.error as any)?.value?.error;
        const failure = classifyResendToErpError(statusCode, errorText);
        toast.error(RESEND_TO_ERP_ERROR_MESSAGES[failure]);
        return;
      }

      const result = (response.data as any)?.data as ResendToErpResult | undefined;
      setShowResendErpDialog(false);
      setSelectedInvoice(null);
      // A 200 only means the callback is queued, not that the ERP accepted
      // it — the real outcome arrives a few seconds later via the poll below.
      toast.success(
        result?.previousSyncFailed ? "Retrying ERP sync — scheduled" : "Resend to ERP scheduled",
      );
      setRefreshTrigger((n) => n + 1);

      setResendErpPollingIrn(irn);
      resendErpPollTokenRef.current += 1;
      const pollToken = resendErpPollTokenRef.current;

      pollErpResyncResult(
        async () => {
          const res = await api.v1.workflow.invoices.outbound({ irn }).get();
          if (res.error || !res.data?.data) return null;
          const data = res.data.data as any;
          return { webhookEvents: data.webhookEvents, lastJobError: data.invoice?.lastJobError };
        },
        () => resendErpPollTokenRef.current !== pollToken,
      ).then((outcome) => {
        if (resendErpPollTokenRef.current !== pollToken) return;
        setResendErpPollingIrn(null);
        if (outcome.outcome === "delivered") {
          toast.success("Sent to ERP");
        } else if (outcome.outcome === "failed") {
          toast.error(`ERP sync failed${outcome.error ? `: ${outcome.error}` : ""}`);
        } else {
          toast.info("Still sending. Check back shortly.");
        }
        setRefreshTrigger((n) => n + 1);
      });
    } catch (error: any) {
      toast.error(error?.message || "Failed to resend invoice to ERP");
    } finally {
      setResendingToErp(false);
    }
  };

  // The exact confirmation sentence the backend's repair-service-id endpoint
  // requires (a t.Literal — any other value is a 400). Shown to the user to
  // confirm, never typed by them, per §5 of the contract doc.
  const REPAIR_CONFIRMATION = "I CONFIRM THIS INVOICE WAS NOT RECEIVED BY NRS";

  const handleRepairServiceId = async () => {
    if (!selectedInvoice || selectedInvoice.type !== "outbound") return;
    setRepairing(true);
    try {
      const api = getAdminApiClient();
      const response = await (api as any).v1.workflow.invoices
        .outbound({ irn: selectedInvoice.irn })
        ["repair-service-id"].post({ confirmation: REPAIR_CONFIRMATION });
      if (response.error) {
        toast.error(
          (response.error as any)?.value?.error || "Failed to repair invoice service ID",
        );
        return;
      }
      const correctedIrn = response.data?.data?.correctedIrn;
      if (correctedIrn) {
        // The repair only rekeys the IRN — it doesn't retry the workflow
        // itself (§5 of the contract doc), so chain straight into a
        // retry-from-step on the corrected IRN to actually resume processing.
        const retryResponse = await api.v1.workflow.invoices
          .outbound({ irn: correctedIrn })
          ["retry-from-step"].post({ fromStep: "transform" });
        if (retryResponse.error) {
          toast.error(
            (retryResponse.error as any)?.value?.error ||
              "IRN repaired, but the retry failed to start — retry manually from the corrected IRN",
          );
        } else {
          toast.success("Invoice IRN repaired and workflow retry started");
        }
      } else {
        toast.success("Invoice IRN repaired");
      }
      setShowRepairDialog(false);
      setSelectedInvoice(null);
      setRefreshTrigger((n) => n + 1);
    } catch (error: any) {
      toast.error(error?.message || "Failed to repair invoice service ID");
    } finally {
      setRepairing(false);
    }
  };

  const handleUpdatePaymentStatus = async () => {
    if (!selectedInvoice) return;
    setUpdatingPaymentStatus(true);
    try {
      const api = getAdminApiClient();

      if (selectedInvoice.type === "inbound") {
        const response = await (api as any).v1.invoicing({ irn: selectedInvoice.irn }).status.patch({
          status: inboundStatusForm.status,
          ...(inboundStatusForm.status === "PAID" && {
            ...(inboundStatusForm.paymentDate && { paymentDate: inboundStatusForm.paymentDate }),
            ...(inboundStatusForm.paymentAmount && { paymentAmount: parseFloat(inboundStatusForm.paymentAmount) }),
            ...(inboundStatusForm.paymentReference && { paymentReference: inboundStatusForm.paymentReference }),
          }),
          ...(inboundStatusForm.status === "REJECTED" &&
            inboundStatusForm.rejectionReason && { rejectionReason: inboundStatusForm.rejectionReason }),
        });
        if (response.error) {
          toast.error((response.error as any)?.value?.error || "Failed to update invoice status");
        } else {
          toast.success("Invoice status updated");
          setShowPaymentStatusDialog(false);
          setInvoices((prev) =>
            prev.map((inv) =>
              inv.irn === selectedInvoice.irn
                ? { ...inv, status: inboundStatusForm.status }
                : inv,
            ),
          );
          setSelectedInvoice(null);
          setRefreshTrigger((n) => n + 1);
        }
        return;
      }

      // Was calling a route that doesn't exist anywhere in the backend
      // (/v1/invoicing/:irn/status) — the real one is PATCH
      // /v1/workflow/invoices/outbound/:irn/payment-status.
      const paymentDetails = {
        ...(paymentStatusForm.paymentDate && { paymentDate: paymentStatusForm.paymentDate }),
        ...(paymentStatusForm.paymentMethod && { paymentMethod: paymentStatusForm.paymentMethod }),
        ...(paymentStatusForm.amountPaid && { amountPaid: parseFloat(paymentStatusForm.amountPaid) }),
        ...(paymentStatusForm.transactionReference && { transactionReference: paymentStatusForm.transactionReference }),
      };
      const response = await (api as any).v1.workflow.invoices
        .outbound({ irn: selectedInvoice.irn })
        ['payment-status'].patch({
          paymentStatus: paymentStatusForm.status,
          ...(Object.keys(paymentDetails).length > 0 && { paymentDetails }),
        });
      if (response.error) {
        toast.error(
          (response.error as any)?.value?.error ||
            "Failed to update payment status",
        );
      } else {
        toast.success("Payment status updated");
        setShowPaymentStatusDialog(false);
        setInvoices((prev) =>
          prev.map((inv) =>
            inv.irn === selectedInvoice.irn
              ? {
                  ...inv,
                  paymentStatus: paymentStatusForm.status as PaymentStatus,
                }
              : inv,
          ),
        );
        setSelectedInvoice(null);
      }
    } catch (error: any) {
      toast.error(error?.message || "Failed to update payment status");
    } finally {
      setUpdatingPaymentStatus(false);
    }
  };

  const handleAcknowledgeInvoice = async (irn: string) => {
    setAcknowledgingIrn(irn);
    try {
      const api = getAdminApiClient();
      const response = await (api as any).v1.invoicing.acknowledge.post({ irn });
      if (response.error) {
        toast.error((response.error as any)?.value?.error || "Failed to acknowledge invoice");
      } else {
        toast.success("Invoice acknowledged");
        setRefreshTrigger((n) => n + 1);
        if (selectedInvoice?.irn === irn) fetchInvoiceDetails(selectedInvoice);
      }
    } catch (error: any) {
      toast.error(error?.message || "Failed to acknowledge invoice");
    } finally {
      setAcknowledgingIrn(null);
    }
  };

  const downloadQrCode = (qrCode: string, filename = "qrcode") => {
    const a = document.createElement("a");
    a.href = qrCode;
    a.download = `${filename}.png`;
    a.click();
  };

  const formatAmount = (amount: number, currency: string) => {
    return new Intl.NumberFormat("en-NG", {
      style: "currency",
      currency: currency || "NGN",
      minimumFractionDigits: 2,
    }).format(amount);
  };

  const TERMINAL_SUCCESS_STATUSES = [
    "DELIVERED",
    "ACKNOWLEDGED",
    "DOWNLOADED",
    "SYNCED_TO_ERP",
    "PAID",
  ];

  const hasUnroutedWebhookEvent = (
    webhookEvents: any[] | undefined,
    routes: any[],
    invoiceStatus?: string,
  ): boolean => {
    if (!webhookEvents?.length || !routes.length) return false;
    if (TERMINAL_SUCCESS_STATUSES.includes((invoiceStatus || "").toUpperCase()))
      return false;
    return webhookEvents.some((evt) => {
      if (evt.deliveredAt || evt.status === "delivered") return false;
      const eventType =
        typeof evt.eventType === "object" ? evt.eventType?.id : evt.eventType;
      if (!eventType) return false;
      const hasActiveRoute = routes.some((route) => {
        const routeEventId =
          typeof route.event === "object" ? route.event?.id : route.event;
        return (
          routeEventId === eventType &&
          route.enabled !== false &&
          Array.isArray(route.actions) &&
          route.actions.length > 0
        );
      });
      return !hasActiveRoute;
    });
  };

  const isFailed = (status: string) => {
    const s = (status || "").toLowerCase();
    return s === "failed" || s === "rejected" || s === "transmission_failed";
  };

  const isDelivered = (status?: string) => (status || "").toLowerCase() === "delivered";

  // The backend's retry-from-step endpoint (transaction-logs.routes.ts)
  // only rejects a retry when the invoice is already fully transmitted AND
  // delivered — every other status (CREATED, RETRYING, VALIDATED, SIGNED,
  // TRANSMITTED, FAILED, etc.) is retriable, not just the obviously-broken
  // ones. So the UI gate is simply "not delivered", matching that rule
  // instead of guessing a narrower list of "stuck" statuses.
  const canRetryFromStep = (status: string) => !isDelivered(status);

  // Client-side mirror of the server's eligibility rule for repair-service-id
  // (§5 of the contract doc) — the button only shows when this looks
  // plausible; the server re-checks all of it (and the tenant's FIRS service
  // ID configuration, which isn't visible here) and 409s if not actually
  // eligible, e.g. the invoice's state changed since this was fetched.
  const isServiceIdRepairEligible = (inv: Invoice | null, details?: any) => {
    if (!inv || inv.type !== "outbound") return false;
    const status = details?.invoice?.status ?? inv.status ?? "";
    const workflowState = details?.invoice?.workflowState ?? inv.workflowState ?? {};
    const irn = details?.invoice?.irn ?? inv.irn ?? "";
    return (
      status === "FAILED" &&
      workflowState?.transmitted === false &&
      workflowState?.delivered === false &&
      typeof irn === "string" &&
      irn.includes("00000000")
    );
  };

  const hasJobError = (inv: Invoice) => {
    if (inv.type !== "outbound") return false;
    return (
      isFailed(inv?.status) &&
      !!inv?.lastJobError &&
      Object.keys(inv.lastJobError).length > 0
    );
  };

  const columns: Column<Invoice>[] = [
    {
      key: "irn",
      header: "IRN",
      sortable: true,
      accessor: (inv) => (
        <div className="flex items-center gap-3">
          <div
            className={cn(
              "w-10 h-10 rounded-lg flex items-center justify-center shrink-0",
              inv.type === "outbound" ? "bg-primary/10" : "bg-accent/10",
            )}
          >
            {inv.type === "outbound" ? (
              <ArrowUpRight className="w-5 h-5 text-primary" />
            ) : (
              <ArrowDownLeft className="w-5 h-5 text-accent" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <p
                className="font-mono font-medium text-sm truncate max-w-[90px]"
                title={inv.irn}
              >
                {inv.irn.slice(0, 12)}…
              </p>
              <button
                className="text-muted-foreground hover:text-foreground shrink-0"
                onClick={(e) => {
                  e.stopPropagation();
                  navigator.clipboard.writeText(inv.irn);
                  toast.success("IRN copied");
                }}
              >
                <Copy className="w-3 h-3" />
              </button>
            </div>
            <p className="text-xs text-muted-foreground capitalize">
              {inv.type}
            </p>
          </div>
        </div>
      ),
    },
    {
      key: "invoiceType",
      header: "Invoice Type",
      sortable: true,
      accessor: (inv) =>
        inv.invoiceType ? (
          <Badge variant="outline" className="text-xs font-normal">
            {inv.invoiceType}
          </Badge>
        ) : (
          <span className="text-muted-foreground text-xs">&mdash;</span>
        ),
    },
    {
      key: "invoiceNumber",
      header: "Invoice Number",
      sortable: true,
      accessor: (inv) =>
        inv.invoiceNumber ? (
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="font-mono text-sm truncate max-w-[120px]" title={inv.invoiceNumber}>
              {inv.invoiceNumber}
            </span>
            <button
              className="text-muted-foreground hover:text-foreground shrink-0"
              onClick={(e) => {
                e.stopPropagation();
                navigator.clipboard.writeText(inv.invoiceNumber!);
                toast.success("Invoice number copied");
              }}
            >
              <Copy className="w-3 h-3" />
            </button>
          </div>
        ) : (
          <span className="text-muted-foreground text-xs">&mdash;</span>
        ),
    },
    {
      key: "status",
      header: "Invoice Status",
      sortable: true,
      accessor: (inv) => {
        const isTerminalSuccess = TERMINAL_SUCCESS_STATUSES.includes(
          inv.status?.toUpperCase() || "",
        );
        const hasError =
          !isTerminalSuccess &&
          (hasJobError(inv) ||
            !!inv.lastJobError?.action ||
            !!inv.hasRoutingError);
        const alreadyFailed = inv.status?.toUpperCase() === "FAILED";
        const displayStatus =
          hasError && !alreadyFailed
            ? "failed"
            : inv.status?.toLowerCase() || "";
        // Inbound TRANSMITTED/SYNCED_TO_ERP mean something different from
        // their outbound namesakes — see transactions/page.tsx for the
        // same logic (this file mirrors it).
        const inboundLabelOverrides: Record<string, string> = {
          transmitted: "Received",
          synced_to_erp: "In ERP",
        };
        const displayLabel =
          hasError && !alreadyFailed
            ? "FAILED"
            : inv.type === "inbound" && inboundLabelOverrides[displayStatus]
              ? inboundLabelOverrides[displayStatus]
              : inv.status;
        const outboundStyles: Record<string, string> = {
          created: "bg-muted text-muted-foreground",
          validated: "bg-success/10 text-success",
          signed: "bg-success/10 text-success",
          transmitted: "bg-success/10 text-success",
          delivered: "bg-success/10 text-success",
          failed: "bg-destructive/10 text-destructive",
          paid: "bg-success/10 text-success",
          rejected: "bg-destructive/10 text-destructive",
          canceled: "bg-muted text-muted-foreground",
        };
        const inboundStyles: Record<string, string> = {
          transmitted: "bg-muted text-muted-foreground",
          acknowledged: "bg-info/10 text-info",
          downloaded: "bg-success/10 text-success",
          synced_to_erp: "bg-success/10 text-success",
          paid: "bg-success/10 text-success",
          rejected: "bg-destructive/10 text-destructive",
          canceled: "bg-muted text-muted-foreground",
          failed: "bg-destructive/10 text-destructive",
        };
        const styles = inv.type === "inbound" ? inboundStyles : outboundStyles;
        return (
          <Badge
            className={cn(
              "text-xs capitalize",
              styles[displayStatus] ?? "bg-muted text-muted-foreground",
            )}
          >
            {displayLabel}
          </Badge>
        );
      },
    },
    {
      key: "paymentStatus",
      header: "Payment Status",
      sortable: true,
      accessor: (inv) => {
        if (!inv.paymentStatus) {
          return <span className="text-muted-foreground text-xs">&mdash;</span>;
        }
        const s = inv.paymentStatus.toUpperCase();
        const styles: Record<string, string> = {
          PAID: "bg-success/10 text-success",
          PARTIAL: "bg-warning/10 text-warning",
          OVERDUE: "bg-destructive/10 text-destructive",
          REJECTED: "bg-destructive/10 text-destructive",
          PENDING: "bg-muted text-muted-foreground",
        };
        return (
          <Badge
            className={cn(
              "text-xs capitalize",
              styles[s] ?? "bg-muted text-muted-foreground",
            )}
          >
            {inv.paymentStatus}
          </Badge>
        );
      },
    },
    {
      key: 'customerName',
      header: 'Counterparty',
      sortable: true,
      accessor: (inv) => {
        const name = inv.type === 'outbound' ? inv.customerName : inv.supplierName;
        const sub = inv.type === 'inbound' && inv.supplierTIN ? inv.supplierTIN : null;
        if (!name) return <span className="text-muted-foreground text-xs">&mdash;</span>;
        return (
          <div className="min-w-0">
            <p className="text-sm font-medium truncate max-w-[130px]" title={name}>{name}</p>
            {sub && <p className="text-xs text-muted-foreground">TIN: {sub}</p>}
            {inv.tenantName && (
              <p className="text-xs text-muted-foreground truncate max-w-[130px]">Tenant: {inv.tenantName}</p>
            )}
          </div>
        );
      },
    },
    {
      key: "qrCode",
      header: "QR Code",
      className: "hidden lg:table-cell",
      accessor: (inv) => {
        if (inv.qrCode) {
          return (
            <div onClick={(e) => e.stopPropagation()}>
              <Popover>
                <PopoverTrigger asChild>
                  <Button variant="ghost" size="icon" className="h-8 w-8">
                    <QrCode className="w-4 h-4" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-4">
                  <div className="flex flex-col items-center gap-2">
                    <img
                      src={inv.qrCode.toString()}
                      alt="QR Code"
                      className="w-[200px] h-[200px]"
                    />
                    <p className="text-xs text-muted-foreground text-center">
                      Scan with the MBS360 Application
                    </p>
                    <Button
                      variant="outline"
                      size="sm"
                      className="w-full"
                      onClick={() => downloadQrCode(inv.qrCode!, inv.irn)}
                    >
                      <Download className="w-3 h-3 mr-2" />
                      Download
                    </Button>
                  </div>
                </PopoverContent>
              </Popover>
            </div>
          );
        }
        return <span className="text-muted-foreground text-xs">&mdash;</span>;
      },
    },
    {
      key: "erpSystem",
      header: "ERP",
      sortable: true,
      className: "hidden md:table-cell",
      accessor: (inv) => {
        const erp = inv.erpSystem || inv.erp;
        if (erp) {
          return (
            <Badge variant="outline" className="text-xs truncate max-w-[90px]" title={erp}>
              {erp}
            </Badge>
          );
        }
        return <span className="text-muted-foreground text-xs">&mdash;</span>;
      },
    },
    {
      key: "createdAt",
      header: "Date",
      sortable: true,
      className: "hidden sm:table-cell",
      accessor: (inv) => (
        <div className="text-sm">
          <p className="font-medium">
            {format(new Date(inv.createdAt), "MMM dd, yyyy")}
          </p>
          <p className="text-xs text-muted-foreground">
            {format(new Date(inv.createdAt), "hh:mm a")}
          </p>
        </div>
      ),
    },
  ];

  const handleSort = (key: string, order: "asc" | "desc") => {
    const sorted = [...invoices].sort((a, b) => {
      let aVal: any = a[key as keyof Invoice];
      let bVal: any = b[key as keyof Invoice];
      if (key === "createdAt" || key === "issueDate") {
        aVal = new Date(aVal || 0).getTime();
        bVal = new Date(bVal || 0).getTime();
      } else if (typeof aVal === "string") {
        aVal = aVal.toLowerCase();
        bVal = (bVal || "").toLowerCase();
      }
      if (aVal < bVal) return order === "asc" ? -1 : 1;
      if (aVal > bVal) return order === "asc" ? 1 : -1;
      return 0;
    });
    setInvoices(sorted);
  };

  const rowActions = (inv: Invoice) => (
    <>
      <DropdownMenuItem onClick={() => handleViewDetails(inv)}>
        <Eye className="w-4 h-4 mr-2" />
        View Details
      </DropdownMenuItem>
      {inv.qrCode && (
        <DropdownMenuItem onClick={() => downloadQrCode(inv.qrCode!, inv.irn)}>
          <Download className="w-4 h-4 mr-2" />
          Download QR Code
        </DropdownMenuItem>
      )}
      {inv.type === "inbound" && (
        <DropdownMenuItem
          disabled={!!inv.workflowState?.acknowledged || acknowledgingIrn === inv.irn}
          onClick={() => handleAcknowledgeInvoice(inv.irn)}
        >
          <CheckCircle className="w-4 h-4 mr-2" />
          {inv.workflowState?.acknowledged
            ? "Already Acknowledged"
            : acknowledgingIrn === inv.irn
              ? "Acknowledging..."
              : "Acknowledge"}
        </DropdownMenuItem>
      )}
      <DropdownMenuSeparator />
      <DropdownMenuItem
        onClick={() => {
          setSelectedInvoice(inv);
          if (inv.type === "inbound") {
            setInboundStatusForm({
              status: "PAID",
              paymentDate: "",
              paymentAmount: "",
              paymentReference: "",
              rejectionReason: "",
            });
          } else {
            setPaymentStatusForm({
              status: (inv.paymentStatus && inv.paymentStatus !== "PENDING" ? inv.paymentStatus : "PAID"),
              paymentDate: "",
              paymentMethod: "",
              amountPaid: "",
              transactionReference: "",
            });
          }
          setShowPaymentStatusDialog(true);
        }}
      >
        <CreditCard className="w-4 h-4 mr-2" />
        {inv.type === "inbound" ? "Update Status" : "Update Payment Status"}
      </DropdownMenuItem>
      {inv.type === "outbound" &&
        (hasJobError(inv) || !!inv.lastJobError?.action || canRetryFromStep(inv.status)) && (
          <DropdownMenuSeparator />
        )}
      {inv.type === "outbound" && isFailed(inv.status) && hasJobError(inv) && (
        <DropdownMenuItem
          onClick={() => {
            setSelectedInvoice(inv);
            setShowResendDialog(true);
          }}
        >
          <RefreshCw className="w-4 h-4 mr-2" />
          Resend Invoice
        </DropdownMenuItem>
      )}
      {inv.type === "outbound" && canRetryFromStep(inv.status) && (
        <DropdownMenuItem
          onClick={() => {
            setSelectedInvoice(inv);
            setInvoiceDetails(null);
            setRetryStep(
              resolveRetryStep(inv.lastJobError?.action, inv.workflowState, inv.invoiceType, inv.workflowSteps),
            );
            setShowRetryDialog(true);
          }}
        >
          <RefreshCw className="w-4 h-4 mr-2" />
          Retry from Step
        </DropdownMenuItem>
      )}
      {inv.type === "outbound" && isDelivered(inv.status) && (
        <DropdownMenuItem
          disabled={resendErpPollingIrn === inv.irn}
          onClick={() => {
            setSelectedInvoice(inv);
            setShowResendErpDialog(true);
          }}
        >
          <Send className="w-4 h-4 mr-2" />
          {resendErpPollingIrn === inv.irn ? "Sending to ERP..." : "Resend to ERP"}
        </DropdownMenuItem>
      )}
    </>
  );

  const stats = statsData;

  const activeTypeLabel =
    activeTab === "outbound" ? "Outbound" : activeTab === "inbound" ? "Inbound" : null;

  const activeTypeDescription =
    activeTab === "outbound"
      ? "Invoices you've issued to your customers and reported to FIRS."
      : activeTab === "inbound"
        ? "Invoices your suppliers have sent you, received via FIRS through your Access Point Provider (APP)."
        : null;

  const emptyMessage =
    activeTab === "outbound"
      ? "No outbound invoices yet. Invoices you issue to customers will appear here once submitted."
      : activeTab === "inbound"
        ? "No inbound invoices yet. Invoices your suppliers send you will appear here once received."
        : "No transactions found";

  // Amount is only meaningful (and required) when actually recording a
  // payment — PARTIAL/OVERDUE/REJECTED don't necessarily mean the full or
  // any amount was paid, but PAID and PARTIAL both represent money having
  // moved, so both need a figure to be useful.
  const isPaymentAmountRequired = paymentStatusForm.status === "PAID" || paymentStatusForm.status === "PARTIAL";
  const paymentAmountValue = parseFloat(paymentStatusForm.amountPaid);
  const paymentAmountExceedsTotal =
    !!paymentStatusForm.amountPaid &&
    !!selectedInvoice &&
    !Number.isNaN(paymentAmountValue) &&
    paymentAmountValue > selectedInvoice.totalAmount;

  return (
    <>
      <div className="space-y-6 animate-fade-in">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="page-title">Invoice Logs</h1>
            <p className="page-subtitle">
              View and manage all inbound and outbound invoices
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              abortRef.current?.abort();
              setRefreshTrigger((n) => n + 1);
            }}
          >
            <RefreshCw
              className={cn("w-4 h-4 mr-2", isLoading && "animate-spin")}
            />
            Refresh
          </Button>
        </div>

        {/* Stats Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
          <Card>
            <CardContent className="p-4 sm:pt-6">
              <div className="flex items-center gap-2 sm:gap-3">
                <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                  <FileText className="w-4 h-4 sm:w-5 sm:h-5 text-primary" />
                </div>
                <div className="min-w-0">
                  {isLoading ? (
                    <Skeleton className="h-7 w-10 mb-1" />
                  ) : (
                    <p className="text-xl sm:text-2xl font-bold">{stats.total}</p>
                  )}
                  <p className="text-xs sm:text-sm text-muted-foreground">
                    Total
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4 sm:pt-6">
              <div className="flex items-center gap-2 sm:gap-3">
                <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                  <ArrowUpRight className="w-4 h-4 sm:w-5 sm:h-5 text-primary" />
                </div>
                <div className="min-w-0">
                  {isLoading ? (
                    <Skeleton className="h-7 w-10 mb-1" />
                  ) : (
                    <p className="text-xl sm:text-2xl font-bold">
                      {stats.outbound}
                    </p>
                  )}
                  <div className="flex items-center gap-1">
                    <p className="text-xs sm:text-sm text-muted-foreground">
                      Outbound
                    </p>
                    <Tooltip>
                      <TooltipTrigger>
                        <Info className="w-3 h-3 text-muted-foreground" />
                      </TooltipTrigger>
                      <TooltipContent>Sales invoices you send out.</TooltipContent>
                    </Tooltip>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4 sm:pt-6">
              <div className="flex items-center gap-2 sm:gap-3">
                <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-lg bg-accent/10 flex items-center justify-center shrink-0">
                  <ArrowDownLeft className="w-4 h-4 sm:w-5 sm:h-5 text-accent" />
                </div>
                <div className="min-w-0">
                  {isLoading ? (
                    <Skeleton className="h-7 w-10 mb-1" />
                  ) : (
                    <p className="text-xl sm:text-2xl font-bold">
                      {stats.inbound}
                    </p>
                  )}
                  <div className="flex items-center gap-1">
                    <p className="text-xs sm:text-sm text-muted-foreground">
                      Inbound
                    </p>
                    <Tooltip>
                      <TooltipTrigger>
                        <Info className="w-3 h-3 text-muted-foreground" />
                      </TooltipTrigger>
                      <TooltipContent>Purchase invoices sent to you.</TooltipContent>
                    </Tooltip>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4 sm:pt-6">
              <div className="flex items-center gap-2 sm:gap-3">
                <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-lg bg-warning/10 flex items-center justify-center shrink-0">
                  <Clock className="w-4 h-4 sm:w-5 sm:h-5 text-warning" />
                </div>
                <div className="min-w-0">
                  {isLoading ? (
                    <Skeleton className="h-7 w-10 mb-1" />
                  ) : (
                    <p className="text-xl sm:text-2xl font-bold">
                      {stats.pending}
                    </p>
                  )}
                  <p className="text-xs sm:text-sm text-muted-foreground">
                    Pending
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Tabs */}
        <Tabs
          value={activeTab}
          onValueChange={(v) => {
            setActiveTab(v as any);
            setPage(1);
            setFilters({});
            setSearchQuery("");
          }}
        >
          <TabsList>
            <TabsTrigger value="all">All Invoices</TabsTrigger>
            <TabsTrigger value="outbound">Outbound</TabsTrigger>
            <TabsTrigger value="inbound">Inbound</TabsTrigger>
          </TabsList>
        </Tabs>

        {(activeTypeLabel || activeTypeDescription) && (
          <div>
            <h2 className="text-base font-semibold">{activeTypeLabel}</h2>
            <p className="text-sm text-muted-foreground">{activeTypeDescription}</p>
          </div>
        )}

        {/* Data Table */}
        <DataTable
          key={activeTab}
          data={invoices}
          columns={columns}
          searchPlaceholder="Search by invoice number, IRN, counterparty..."
          filters={transactionFilters}
          rowActions={rowActions}
          onRowClick={handleViewDetails}
          isLoading={isLoading}
          currentPage={page}
          totalItems={total}
          pageSize={pageSize}
          onPageChange={setPage}
          onExport={async () => setExportDialogOpen(true)}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setPage(1);
          }}
          onSearch={(q) => {
            if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
            searchDebounceRef.current = setTimeout(() => {
              setSearchQuery(q);
              setPage(1);
            }, 400);
          }}
          onFilterChange={(f) => {
            setFilters(f);
            setPage(1);
          }}
          onSort={handleSort}
          emptyMessage={emptyMessage}
        />
      </div>

      <ExportDialog
        open={exportDialogOpen}
        onOpenChange={setExportDialogOpen}
        flow={exportFlow}
        resource="outbound_invoices"
        label="transactions export"
        scope={{
          from: exportRange.from,
          to: exportRange.to,
          filters: {
            type: activeTab !== "all" ? activeTab : undefined,
            status: filters.status && filters.status !== "all" ? filters.status : undefined,
            search: searchQuery || undefined,
          },
        }}
      />

      {/* Invoice Details Modal */}
      <Dialog open={showDetailModal} onOpenChange={setShowDetailModal}>
        <DialogContent className="w-[95vw] max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Invoice Details</DialogTitle>
            <DialogDescription>
              {selectedInvoice?.type === "outbound" ? "Outbound" : "Inbound"}{" "}
              Invoice —{" "}
              {invoiceDetails?.invoice?.invoiceNumber ||
                selectedInvoice?.invoiceNumber ||
                selectedInvoice?.irn}
              {selectedInvoice?.tenantName &&
                ` · ${selectedInvoice.tenantName}`}
            </DialogDescription>
          </DialogHeader>
          {detailLoading ? (
            <div className="space-y-4 py-2">
              <div className="flex gap-2">
                <Skeleton className="h-8 w-24 rounded-md" />
                <Skeleton className="h-8 w-20 rounded-md" />
                <Skeleton className="h-8 w-24 rounded-md" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4 pt-2">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div key={i} className="space-y-1.5">
                    <Skeleton className="h-3 w-24" />
                    <Skeleton className="h-4 w-40" />
                  </div>
                ))}
              </div>
            </div>
          ) : detailError ? (
            <div className="flex flex-col items-center justify-center py-10 gap-3 text-center">
              <AlertCircle className="w-8 h-8 text-destructive" />
              <div>
                <p className="text-sm font-medium text-destructive">Failed to load invoice details</p>
                <p className="text-xs text-muted-foreground mt-1">{detailError}</p>
              </div>
              <Button size="sm" variant="outline" onClick={() => selectedInvoice && fetchInvoiceDetails(selectedInvoice)}>
                <RefreshCw className="w-3 h-3 mr-2" />
                Retry
              </Button>
            </div>
          ) : invoiceDetails ? (
            <Tabs defaultValue="overview" className="w-full animate-fade-in">
              <TabsList className="w-full flex overflow-x-auto">
                <TabsTrigger value="overview" className="text-xs sm:text-sm">
                  Overview
                </TabsTrigger>

                <TabsTrigger value="history" className="text-xs sm:text-sm">
                  History
                </TabsTrigger>
                {selectedInvoice?.type === "outbound" && (
                  <TabsTrigger value="webhooks" className="text-xs sm:text-sm">
                    Webhooks
                    {typeof invoiceDetails?.webhookEventsTotal === "number" && (
                      <span className="ml-1 text-muted-foreground">
                        ({invoiceDetails.webhookEventsTotal})
                      </span>
                    )}
                  </TabsTrigger>
                )}
              </TabsList>
              <ScrollArea className="max-h-[65vh]">
                {/* OVERVIEW */}
                <TabsContent
                  value="overview"
                  className="space-y-4 mt-4 overflow-y-auto max-h-[60vh] pb-4"
                >
                  <p className="text-xs text-muted-foreground">
                    Where this invoice is in processing, plus its core details — business, buyer, amounts, and QR code.
                  </p>
                  {/* Workflow State Pipeline */}
                  {invoiceDetails.invoice?.workflowState && (
                    <div className="p-4 bg-muted/50 rounded-lg border">
                      <p className="text-xs font-medium text-muted-foreground mb-3">
                        Workflow Progress
                      </p>
                      <div className="flex items-center gap-1 flex-wrap">
                        {(
                          (invoiceDetails.invoice?.type ?? selectedInvoice?.type) === "inbound"
                            ? INBOUND_WORKFLOW_STEP_MAP
                            : getOutboundProgressSteps(invoiceDetails.invoice?.workflowSteps)
                        ).map((s, idx, arr) => {
                          const done =
                            !!invoiceDetails.invoice.workflowState[s.stateKey];
                          return (
                            <div
                              key={s.stateKey}
                              className="flex items-center gap-1"
                            >
                              <div
                                className={cn(
                                  "flex items-center gap-1.5 px-2 py-1 rounded text-xs font-medium",
                                  done
                                    ? "bg-success/15 text-success"
                                    : "bg-muted text-muted-foreground",
                                )}
                              >
                                {done ? (
                                  <CheckCircle className="w-3 h-3" />
                                ) : (
                                  <Clock className="w-3 h-3" />
                                )}
                                <span className="capitalize">{s.label}</span>
                              </div>
                              {idx < arr.length - 1 && (
                                <div
                                  className={cn(
                                    "h-px w-4",
                                    done ? "bg-success/40" : "bg-border",
                                  )}
                                />
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Not sent to ERP (inbound only) */}
                  {(invoiceDetails.invoice?.type ?? selectedInvoice?.type) === "inbound" &&
                    invoiceDetails.invoice?.workflowState &&
                    !invoiceDetails.invoice.workflowState.notified &&
                    (invoiceDetails.invoice?.status ?? selectedInvoice?.status)?.toUpperCase() !== "TRANSMITTED" && (
                      <div className="p-3 bg-warning/10 border border-warning/20 rounded-lg flex items-center justify-between gap-3 flex-wrap">
                        <p className="text-sm text-foreground">
                          Not sent to ERP — no inbound ERP sync is configured for this tenant, or it's disabled.
                        </p>
                        <Link
                          href="/admin/tenants/erp-sync-config"
                          className="text-xs font-medium text-primary hover:underline shrink-0"
                        >
                          Configure inbound ERP sync →
                        </Link>
                      </div>
                    )}

                  {/* QR Code — inbound invoices never have one */}
                  {(invoiceDetails.invoice?.type ?? selectedInvoice?.type) !== "inbound" &&
                    (invoiceDetails.invoice?.qrCode ||
                    selectedInvoice?.qrCode) && (
                    <div className="flex flex-col items-center gap-2 p-4 bg-muted/50 rounded-lg border w-fit">
                      <p className="text-xs font-medium text-muted-foreground">
                        QR Code
                      </p>
                      <div className="p-2 bg-white rounded border">
                        <img
                          src={(
                            invoiceDetails.invoice?.qrCode ||
                            selectedInvoice?.qrCode ||
                            ""
                          ).toString()}
                          alt="QR Code"
                          className="w-[140px] h-[140px]"
                        />
                      </div>
                      <p className="text-xs text-muted-foreground text-center">
                        Scan with the MBS360 Application
                      </p>
                      <Button
                        variant="outline"
                        size="sm"
                        className="w-full"
                        onClick={() =>
                          downloadQrCode(
                            (
                              invoiceDetails.invoice?.qrCode ||
                              selectedInvoice?.qrCode ||
                              ""
                            ).toString(),
                            selectedInvoice?.irn || "qrcode",
                          )
                        }
                      >
                        <Download className="w-3 h-3 mr-2" />
                        Download QR Code
                      </Button>
                    </div>
                  )}

                  {/* Core fields */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3">
                    <div>
                      <p className="text-xs text-muted-foreground">IRN</p>
                      <div className="flex items-center gap-1.5">
                        <p className="font-mono text-xs break-all">
                          {invoiceDetails.invoice?.irn || selectedInvoice?.irn}
                        </p>
                        <button
                          className="text-muted-foreground hover:text-foreground shrink-0"
                          onClick={() => {
                            navigator.clipboard.writeText(invoiceDetails.invoice?.irn || selectedInvoice?.irn || "");
                            toast.success("IRN copied");
                          }}
                        >
                          <Copy className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                    {invoiceDetails.invoice?.invoiceNumber && (
                      <div>
                        <p className="text-xs text-muted-foreground">
                          Invoice Number
                        </p>
                        <div className="flex items-center gap-1.5">
                          <p className="font-mono text-xs break-all">
                            {invoiceDetails.invoice.invoiceNumber}
                          </p>
                          <button
                            className="text-muted-foreground hover:text-foreground shrink-0"
                            onClick={() => {
                              navigator.clipboard.writeText(invoiceDetails.invoice.invoiceNumber);
                              toast.success("Invoice number copied");
                            }}
                          >
                            <Copy className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    )}
                    {invoiceDetails.invoice?.customerName && (
                      <div>
                        <p className="text-xs text-muted-foreground">
                          Customer
                        </p>
                        <p className="text-xs break-all">
                          {invoiceDetails.invoice.customerName}
                        </p>
                      </div>
                    )}
                    {(invoiceDetails.invoice?.type ?? selectedInvoice?.type) === "inbound" &&
                      invoiceDetails.invoice?.supplierName && (
                        <div>
                          <p className="text-xs text-muted-foreground">Supplier</p>
                          <p className="text-xs break-all">
                            {invoiceDetails.invoice.supplierName}
                            {invoiceDetails.invoice?.supplierTIN && ` (${invoiceDetails.invoice.supplierTIN})`}
                          </p>
                        </div>
                      )}
                    <div>
                      <p className="text-xs text-muted-foreground">
                        Invoice Status
                      </p>
                      <StatusBadge
                        status={(() => {
                          const raw =
                            hasUnroutedWebhookEvent(
                              invoiceDetails.webhookEvents,
                              eventRoutes,
                              invoiceDetails.invoice?.status,
                            ) &&
                            (
                              invoiceDetails.invoice?.status || ""
                            ).toUpperCase() !== "FAILED"
                              ? "failed"
                              : invoiceDetails.invoice?.status ||
                                selectedInvoice?.status ||
                                "";
                          const normalized = raw.toLowerCase().replace(/_/g, " ");
                          const type = invoiceDetails.invoice?.type ?? selectedInvoice?.type;
                          return type === "inbound" && normalized === "transmitted"
                            ? "received"
                            : normalized;
                        })()}
                      />
                    </div>
                    {selectedInvoice?.tenantName && (
                      <div>
                        <p className="text-xs text-muted-foreground">Tenant</p>
                        <p className="text-sm font-medium">
                          {selectedInvoice.tenantName}
                        </p>
                      </div>
                    )}
                    <div>
                      <p className="text-xs text-muted-foreground">Due Date</p>
                      <p className="text-xs">
                        {invoiceDetails.invoice?.dueDate
                          ? format(new Date(invoiceDetails.invoice.dueDate), "PP")
                          : "No due date"}
                      </p>
                    </div>
                    {invoiceDetails.invoice?.paymentDetails && (
                      <div>
                        <p className="text-xs text-muted-foreground">Payment Details</p>
                        <p className="text-xs break-all">
                          {invoiceDetails.invoice.paymentDetails.amountPaid !== undefined &&
                            `${selectedInvoice?.currency || ""} ${invoiceDetails.invoice.paymentDetails.amountPaid.toLocaleString()}`}
                          {invoiceDetails.invoice.paymentDetails.paymentDate &&
                            ` on ${format(new Date(invoiceDetails.invoice.paymentDetails.paymentDate), "PP")}`}
                          {invoiceDetails.invoice.paymentDetails.transactionReference &&
                            ` · Ref ${invoiceDetails.invoice.paymentDetails.transactionReference}`}
                        </p>
                      </div>
                    )}
                    {invoiceDetails.invoice?.rejectionReason && (
                      <div>
                        <p className="text-xs text-muted-foreground">Rejection Reason</p>
                        <p className="text-xs break-all">{invoiceDetails.invoice.rejectionReason}</p>
                      </div>
                    )}
                    {invoiceDetails.invoice?.paymentStatus && (
                      <div>
                        <p className="text-xs text-muted-foreground">
                          Payment Status
                        </p>
                        <StatusBadge
                          status={invoiceDetails.invoice.paymentStatus}
                        />
                      </div>
                    )}
                    {(invoiceDetails.invoice?.erp ||
                      selectedInvoice?.erpSystem) && (
                      <div>
                        <p className="text-xs text-muted-foreground">
                          ERP System
                        </p>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <Package className="w-4 h-4 text-primary" />
                          <span className="text-sm font-medium capitalize">
                            {(
                              invoiceDetails.invoice?.erp ||
                              selectedInvoice?.erpSystem ||
                              ""
                            ).replace(/_/g, " ")}
                          </span>
                        </div>
                      </div>
                    )}
                    {invoiceDetails.invoice?.validationAttempts !==
                      undefined && (
                      <div>
                        <p className="text-xs text-muted-foreground">
                          Validation Attempts
                        </p>
                        <p className="text-sm font-medium">
                          {invoiceDetails.invoice.validationAttempts}
                        </p>
                      </div>
                    )}
                    <div>
                      <p className="text-xs text-muted-foreground">Created</p>
                      <p className="text-sm">
                        {format(
                          new Date(
                            invoiceDetails.invoice?.createdAt ||
                              selectedInvoice?.createdAt ||
                              Date.now(),
                          ),
                          "PPpp",
                        )}
                      </p>
                    </div>
                    {invoiceDetails.invoice?.updatedAt && (
                      <div>
                        <p className="text-xs text-muted-foreground">
                          Last Updated
                        </p>
                        <p className="text-sm">
                          {format(
                            new Date(invoiceDetails.invoice.updatedAt),
                            "PPpp",
                          )}
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Validation Errors */}
                  {invoiceDetails.invoice?.validationErrors?.length > 0 && (
                    <div className="space-y-2">
                      <p className="text-sm font-medium text-destructive">
                        Validation Errors ({invoiceDetails.invoice.validationErrors.length})
                      </p>
                      {invoiceDetails.invoice.validationErrors.map((err: any, idx: number) => (
                        <FriendlyErrorBlock key={idx} error={humanizeValidationErrorEntry(err)} />
                      ))}
                    </div>
                  )}

                  {/* Unrouted event warning (no lastJobError but event has no active routing) */}
                  {hasUnroutedWebhookEvent(
                    invoiceDetails.webhookEvents,
                    eventRoutes,
                    invoiceDetails.invoice?.status,
                  ) &&
                    !(
                      invoiceDetails.invoice?.lastJobError &&
                      Object.keys(invoiceDetails.invoice.lastJobError).length >
                        0
                    ) && (
                      <div className="p-3 bg-destructive/10 border border-destructive/20 rounded-lg space-y-1">
                        <p className="text-sm font-medium text-destructive">
                          Routing Error
                        </p>
                        <p className="text-xs text-foreground">
                          No actions are routed to this event type. The invoice
                          could not be processed. Please review your ERP sync
                          configuration and ensure the relevant event type has
                          active routing rules.
                        </p>
                      </div>
                    )}

                  {/* Last Job Error */}
                  {invoiceDetails.invoice?.lastJobError?.errorCode === "TENANT_SERVICE_ID_MISSING" ? (
                    <ServiceIdMissingBanner
                      hints={invoiceDetails.invoice.lastJobError?.hints}
                      tenantServiceIdHref={
                        invoiceDetails.invoice?.tenantId
                          ? `/admin/tenants/${invoiceDetails.invoice.tenantId}`
                          : undefined
                      }
                    />
                  ) : (
                    invoiceDetails.invoice?.lastJobError &&
                    Object.keys(invoiceDetails.invoice.lastJobError).length >
                      0 && invoiceDetails.status && (
                      <FriendlyErrorBlock
                        title="Last Job Error"
                        error={humanizeInvoiceError(invoiceDetails.invoice.lastJobError)}
                        hints={invoiceDetails.invoice.lastJobError?.hints}
                      />
                    )
                  )}
                  {/* Template defaults used when this invoice was transformed */}
                  {invoiceDetails.invoice?.metadata?.warnings?.length > 0 && (
                    <TemplateWarningsList warnings={invoiceDetails.invoice.metadata.warnings} />
                  )}
                </TabsContent>

                {/* STATUS HISTORY */}
                <TabsContent
                  value="history"
                  className="space-y-4 mt-4 overflow-auto max-h-[50vh]"
                >
                  <p className="text-xs text-muted-foreground">
                    A timeline of every workflow step this invoice has gone through, with the outcome and any error at each step.
                  </p>
                  {invoiceDetails.statusHistory?.length > 0 ? (
                    <div className="relative pl-4 space-y-0">
                      {[...invoiceDetails.statusHistory].reverse().map(
                        (entry: any, idx: number) => (
                          <div key={idx} className="flex gap-3">
                            {/* timeline */}
                            <div className="flex flex-col items-center">
                              <div
                                className={cn(
                                  "w-2.5 h-2.5 rounded-full shrink-0 mt-3.5",
                                  entry.status === "failed"
                                    ? "bg-destructive"
                                    : "bg-success",
                                )}
                              />
                              {idx <
                                invoiceDetails.statusHistory.length - 1 && (
                                <div className="w-px flex-1 bg-border" />
                              )}
                            </div>
                            <div
                              className={cn(
                                "flex-1 p-3 border rounded-lg space-y-2 mb-1",
                                entry.status === "failed"
                                  ? "border-destructive/30 bg-destructive/5"
                                  : "border-border bg-muted/20",
                              )}
                            >
                              <div className="flex items-center justify-between gap-2 flex-wrap">
                                <p className="text-sm font-semibold capitalize">
                                  {`Step ${invoiceDetails.statusHistory.length - idx}: ${(entry.step || "status change").replace(/_/g, " ")}`}
                                </p>
                                <StatusBadge
                                  status={entry.status || "unknown"}
                                />
                              </div>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 text-xs">
                                {entry.at && (
                                  <div>
                                    <span className="text-muted-foreground">
                                      Time:{" "}
                                    </span>
                                    <span>
                                      {format(
                                        new Date(entry.at),
                                        "MMM dd, yyyy · hh:mm:ss a",
                                      )}
                                    </span>
                                  </div>
                                )}
                              </div>
                              {entry.error && (
                                <div className="p-2 bg-destructive/10 border border-destructive/20 rounded text-xs text-foreground">
                                  <span className="font-medium text-destructive">
                                    Error:{" "}
                                  </span>
                                  {entry.error}
                                </div>
                              )}
                            </div>
                          </div>
                        ),
                      )}
                    </div>
                  ) : (
                    <p className="text-muted-foreground text-center py-8 text-sm">
                      No status history available
                    </p>
                  )}
                </TabsContent>

                {/* WEBHOOKS */}
                {selectedInvoice?.type === "outbound" && (
                  <TabsContent
                    value="webhooks"
                    className="space-y-4 mt-4 overflow-auto max-h-[50vh]"
                  >
                    <p className="text-xs text-muted-foreground">
                      Every webhook event tied to this invoice — what triggered it, its delivery status, and the jobs it ran.
                    </p>
                    {invoiceDetails.webhookEvents?.length > 0 ? (
                      <div className="space-y-4">
                        {[...invoiceDetails.webhookEvents].reverse().map(
                          (event: any, idx: number) => (
                            <div
                              key={idx}
                              className={cn(
                                "border rounded-lg overflow-hidden",
                                event.status === "failed"
                                  ? "border-destructive/30"
                                  : "border-border",
                              )}
                            >
                              <div className="flex items-center justify-between px-4 py-3 bg-muted/50 border-b flex-wrap gap-2">
                                <div className="space-y-0.5">
                                  <p className="text-sm font-medium">
                                    {event.eventType || "Webhook Event"}
                                  </p>
                                  {event.eventId && (
                                    <p className="text-xs font-mono text-muted-foreground">
                                      {event.eventId}
                                    </p>
                                  )}
                                </div>
                                <StatusBadge
                                  status={event.status || "pending"}
                                />
                              </div>
                              <div className="px-4 py-3 space-y-3">
                                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                                  {event.receivedAt && (
                                    <div>
                                      <p className="text-muted-foreground">
                                        Received
                                      </p>
                                      <p>
                                        {format(
                                          new Date(event.receivedAt),
                                          "PPpp",
                                        )}
                                      </p>
                                    </div>
                                  )}
                                  {event.deliveredAt && (
                                    <div>
                                      <p className="text-muted-foreground">
                                        Delivered
                                      </p>
                                      <p>
                                        {format(
                                          new Date(event.deliveredAt),
                                          "PPpp",
                                        )}
                                      </p>
                                    </div>
                                  )}
                                  {event.failedAt && (
                                    <div>
                                      <p className="text-muted-foreground">
                                        Failed At
                                      </p>
                                      <p className="text-destructive font-medium">
                                        {format(
                                          new Date(event.failedAt),
                                          "PPpp",
                                        )}
                                      </p>
                                    </div>
                                  )}
                                </div>
                                {event.failureReason && (
                                  <div className="p-2 bg-destructive/10 border border-destructive/20 rounded text-xs">
                                    <p className="font-medium text-destructive mb-0.5">
                                      Failure Reason
                                    </p>
                                    <p className="text-foreground">
                                      {event.failureReason}
                                    </p>
                                  </div>
                                )}
                                {event.jobErrors?.length > 0 && (
                                  <div>
                                    <p className="text-xs font-medium text-destructive mb-1.5">
                                      Job Errors
                                    </p>
                                    <div className="space-y-2">
                                      {event.jobErrors.map(
                                        (jobErr: any, jIdx: number) => (
                                          <div
                                            key={jIdx}
                                            className="p-2 bg-destructive/10 border border-destructive/20 rounded text-xs space-y-1"
                                          >
                                            <div className="flex items-center gap-3 flex-wrap">
                                              <span className="font-medium text-foreground">
                                                Step {jobErr.step}:{" "}
                                                {jobErr.action}
                                              </span>
                                              {jobErr.failedAt && (
                                                <span className="text-muted-foreground">
                                                  {format(
                                                    new Date(jobErr.failedAt),
                                                    "PPpp",
                                                  )}
                                                </span>
                                              )}
                                            </div>
                                            <p className="text-foreground">
                                              {jobErr.error}
                                            </p>
                                          </div>
                                        ),
                                      )}
                                    </div>
                                  </div>
                                )}
                              </div>
                            </div>
                          ),
                        )}
                      </div>
                    ) : (
                      <p className="text-muted-foreground text-center py-8 text-sm">
                        No webhook events available
                      </p>
                    )}
                  </TabsContent>
                )}
              </ScrollArea>
            </Tabs>
          ) : null}
          <DialogFooter className="flex-col sm:flex-row gap-2">
            {detailLoading ? (
              <>
                <Skeleton className="h-9 w-28 rounded-md" />
                <Skeleton className="h-9 w-20 rounded-md" />
              </>
            ) : (
              <>
                {selectedInvoice &&
                  isFailed(selectedInvoice.status) &&
                  hasJobError(selectedInvoice) && (
                  <Button
                    variant="outline"
                    className="w-full sm:w-auto"
                    onClick={() => {
                      setShowDetailModal(false);
                      setShowResendDialog(true);
                    }}
                  >
                    <RefreshCw className="w-4 h-4 mr-2" />
                    Resend Invoice
                  </Button>
                )}
                {selectedInvoice?.type === "outbound" &&
                  canRetryFromStep(
                    invoiceDetails?.invoice?.status ??
                      selectedInvoice?.status ??
                      "",
                  ) && (
                    <Button
                      variant="outline"
                      className="w-full sm:w-auto"
                      onClick={() => {
                        const lastJobErrorAction =
                          invoiceDetails?.invoice?.lastJobError?.action ??
                          selectedInvoice?.lastJobError?.action;
                        const workflowState =
                          invoiceDetails?.invoice?.workflowState ?? selectedInvoice?.workflowState;
                        const invoiceType =
                          invoiceDetails?.invoice?.invoiceType ?? selectedInvoice?.invoiceType;
                        const workflowSteps =
                          invoiceDetails?.invoice?.workflowSteps ?? selectedInvoice?.workflowSteps;
                        setShowDetailModal(false);
                        setRetryStep(resolveRetryStep(lastJobErrorAction, workflowState, invoiceType, workflowSteps));
                        setShowRetryDialog(true);
                      }}
                    >
                      <RefreshCw className="w-4 h-4 mr-2" />
                      Retry from Step
                    </Button>
                  )}
                {selectedInvoice?.type === "outbound" &&
                  isDelivered(
                    invoiceDetails?.invoice?.status ?? selectedInvoice?.status,
                  ) && (
                    <Button
                      variant="outline"
                      className="w-full sm:w-auto"
                      disabled={resendErpPollingIrn === selectedInvoice?.irn}
                      onClick={() => {
                        setShowDetailModal(false);
                        setShowResendErpDialog(true);
                      }}
                    >
                      <Send className="w-4 h-4 mr-2" />
                      {resendErpPollingIrn === selectedInvoice?.irn
                        ? "Sending to ERP..."
                        : "Resend to ERP"}
                    </Button>
                  )}
                {selectedInvoice?.type === "inbound" && (
                  <Button
                    variant="outline"
                    className="w-full sm:w-auto"
                    disabled={
                      !!invoiceDetails?.invoice?.workflowState?.acknowledged ||
                      acknowledgingIrn === selectedInvoice?.irn
                    }
                    onClick={() => selectedInvoice && handleAcknowledgeInvoice(selectedInvoice.irn)}
                  >
                    <CheckCircle className="w-4 h-4 mr-2" />
                    {invoiceDetails?.invoice?.workflowState?.acknowledged
                      ? "Already Acknowledged"
                      : acknowledgingIrn === selectedInvoice?.irn
                        ? "Acknowledging..."
                        : "Acknowledge"}
                  </Button>
                )}
                {isServiceIdRepairEligible(selectedInvoice, invoiceDetails) && (
                  <Button
                    variant="outline"
                    className="w-full sm:w-auto"
                    onClick={() => {
                      setShowDetailModal(false);
                      setShowRepairDialog(true);
                    }}
                  >
                    <RefreshCw className="w-4 h-4 mr-2" />
                    Repair Service ID
                  </Button>
                )}
                <Button
                  variant="outline"
                  className="w-full sm:w-auto"
                  onClick={() => setShowDetailModal(false)}
                >
                  Close
                </Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Retry from Step Dialog */}
      <Dialog open={showRetryDialog} onOpenChange={setShowRetryDialog}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Retry from Step</DialogTitle>
            <DialogDescription>
              Resume the failed workflow for invoice{" "}
              <strong className="break-all">
                {selectedInvoice?.invoiceNumber || selectedInvoice?.irn}
              </strong>{" "}
              from a specific step.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <Label>Start from step</Label>
            <Select value={retryStep} onValueChange={setRetryStep}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {getRetryStepOptions(
                  invoiceDetails?.invoice?.invoiceType ?? selectedInvoice?.invoiceType,
                  invoiceDetails?.invoice?.workflowSteps ?? selectedInvoice?.workflowSteps,
                  invoiceDetails?.invoice?.lastJobError?.action ?? selectedInvoice?.lastJobError?.action,
                ).map((step) => {
                  const workflowState = invoiceDetails?.invoice?.workflowState ?? selectedInvoice?.workflowState;
                  const done = step.stateKey ? !!workflowState?.[step.stateKey] : undefined;
                  return (
                    <SelectItem key={step.value} value={step.value}>
                      <div className="flex w-full flex-col py-0.5 text-left">
                        <span>
                          {step.label}
                          {done !== undefined && (
                            <span className={cn("ml-1.5 text-xs", done ? "text-success" : "text-muted-foreground")}>
                              · {done ? "Done" : "Pending"}
                            </span>
                          )}
                        </span>
                        <span className="text-xs text-muted-foreground font-normal whitespace-normal">
                          {step.description}
                        </span>
                      </div>
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              Defaults to where this invoice actually left off. Pick a different step only to
              deliberately re-run it — everything from that point on will be reprocessed.
            </p>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setShowRetryDialog(false);
                setSelectedInvoice(null);
              }}
            >
              Cancel
            </Button>
            <Button
              onClick={handleRetryFromStep}
              disabled={retrying}
              className="bg-warning text-warning-foreground hover:bg-warning/90"
            >
              {retrying ? "Retrying..." : "Retry"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Repair Service ID Confirmation Dialog */}
      <AlertDialog
        open={showRepairDialog}
        onOpenChange={(open) => {
          setShowRepairDialog(open);
          if (!open) setSelectedInvoice(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Repair Invoice Service ID</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-3">
                <p>
                  Invoice{" "}
                  <strong className="break-all">
                    {selectedInvoice?.invoiceNumber || selectedInvoice?.irn}
                  </strong>{" "}
                  was generated with the default FIRS service-ID placeholder and is permanently
                  stuck failed. This will rekey its IRN with the tenant&apos;s real FIRS service
                  ID and immediately resume processing from the transform step.
                </p>
                <p className="font-medium text-foreground">
                  Only proceed if this invoice was NOT received by NRS. By confirming, you attest:
                </p>
                <p className="px-3 py-2 rounded-md bg-muted font-mono text-xs">
                  {REPAIR_CONFIRMATION}
                </p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setSelectedInvoice(null)}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={handleRepairServiceId}
              className="bg-warning text-warning-foreground hover:bg-warning/90"
              disabled={repairing}
            >
              {repairing ? "Repairing..." : "I Confirm — Repair Service ID"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Resend Confirmation Dialog */}
      <AlertDialog open={showResendDialog} onOpenChange={setShowResendDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Resend Invoice</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to resend invoice{" "}
              <strong className="break-all">
                {selectedInvoice?.invoiceNumber || selectedInvoice?.irn}
              </strong>
              ? This will restart the workflow from the beginning.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setSelectedInvoice(null)}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={handleResend}
              className="bg-warning text-warning-foreground hover:bg-warning/90"
              disabled={resending}
            >
              {resending ? "Resending..." : "Resend Invoice"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Resend to ERP Confirmation Dialog */}
      <AlertDialog open={showResendErpDialog} onOpenChange={setShowResendErpDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Resend to ERP</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to resend invoice{" "}
              <strong className="break-all">
                {selectedInvoice?.invoiceNumber || selectedInvoice?.irn}
              </strong>{" "}
              to the ERP? This triggers a one-off sync outside the invoice's
              normal automatic delivery.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setSelectedInvoice(null)}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={handleResendToErp}
              disabled={resendingToErp}
            >
              {resendingToErp ? "Resending..." : "Resend to ERP"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Update Payment Status Dialog */}
      <Dialog
        open={showPaymentStatusDialog}
        onOpenChange={(open) => {
          setShowPaymentStatusDialog(open);
          if (!open) setSelectedInvoice(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {selectedInvoice?.type === "inbound" ? "Update Status" : "Update Payment Status"}
            </DialogTitle>
            <DialogDescription>
              {selectedInvoice?.type === "inbound"
                ? `Mark invoice ${selectedInvoice?.irn} as paid or rejected`
                : `Update the payment status for invoice ${selectedInvoice?.irn}`}
            </DialogDescription>
          </DialogHeader>
          {selectedInvoice?.type === "inbound" ? (
            <div className="space-y-4 py-2">
              <div className="space-y-2">
                <Label>Status <span className="text-destructive">*</span></Label>
                <Select
                  value={inboundStatusForm.status}
                  onValueChange={(v: "PAID" | "REJECTED") =>
                    setInboundStatusForm((f) => ({ ...f, status: v }))
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="PAID">Paid</SelectItem>
                    <SelectItem value="REJECTED">Rejected</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {inboundStatusForm.status === "PAID" ? (
                <>
                  <div className="space-y-2">
                    <Label>Payment Date</Label>
                    <Input
                      type="date"
                      value={inboundStatusForm.paymentDate}
                      onChange={(e) =>
                        setInboundStatusForm((f) => ({ ...f, paymentDate: e.target.value }))
                      }
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Payment Amount</Label>
                    <Input
                      type="number"
                      step="0.01"
                      placeholder="e.g. 220731.45"
                      value={inboundStatusForm.paymentAmount}
                      onChange={(e) =>
                        setInboundStatusForm((f) => ({ ...f, paymentAmount: e.target.value }))
                      }
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Payment Reference</Label>
                    <Input
                      placeholder="e.g. TRF-1"
                      value={inboundStatusForm.paymentReference}
                      onChange={(e) =>
                        setInboundStatusForm((f) => ({ ...f, paymentReference: e.target.value }))
                      }
                    />
                  </div>
                </>
              ) : (
                <div className="space-y-2">
                  <Label>Rejection Reason</Label>
                  <Input
                    placeholder="e.g. Wrong quantity"
                    value={inboundStatusForm.rejectionReason}
                    onChange={(e) =>
                      setInboundStatusForm((f) => ({ ...f, rejectionReason: e.target.value }))
                    }
                  />
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4 py-2">
              <div className="space-y-2">
                <Label>Status <span className="text-destructive">*</span></Label>
                <Select
                  value={paymentStatusForm.status}
                  onValueChange={(v: PaymentStatus) =>
                    setPaymentStatusForm((f) => ({ ...f, status: v }))
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="PAID">Paid</SelectItem>
                    <SelectItem value="PARTIAL">Partial</SelectItem>
                    <SelectItem value="OVERDUE">Overdue</SelectItem>
                    <SelectItem value="REJECTED">Rejected</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Payment Date</Label>
                <Input
                  type="date"
                  value={paymentStatusForm.paymentDate}
                  onChange={(e) =>
                    setPaymentStatusForm((f) => ({
                      ...f,
                      paymentDate: e.target.value,
                    }))
                  }
                />
              </div>
              <div className="space-y-2">
                <Label>Payment Method</Label>
                <Input
                  placeholder="e.g. bank_transfer"
                  value={paymentStatusForm.paymentMethod}
                  onChange={(e) =>
                    setPaymentStatusForm((f) => ({
                      ...f,
                      paymentMethod: e.target.value,
                    }))
                  }
                />
              </div>
              <div className="space-y-2">
                <Label>
                  Amount Paid {isPaymentAmountRequired && <span className="text-destructive">*</span>}
                </Label>
                <Input
                  type="number"
                  step="0.01"
                  placeholder="e.g. 220731.45"
                  value={paymentStatusForm.amountPaid}
                  onChange={(e) =>
                    setPaymentStatusForm((f) => ({
                      ...f,
                      amountPaid: e.target.value,
                    }))
                  }
                />
                {paymentAmountExceedsTotal && (
                  <p className="text-xs text-destructive">
                    Amount paid can't exceed the invoice total ({formatAmount(selectedInvoice!.totalAmount, selectedInvoice!.currency)}).
                  </p>
                )}
              </div>
              <div className="space-y-2">
                <Label>Transaction Reference</Label>
                <Input
                  placeholder="e.g. TRF-20260406-XXXXX"
                  value={paymentStatusForm.transactionReference}
                  onChange={(e) =>
                    setPaymentStatusForm((f) => ({
                      ...f,
                      transactionReference: e.target.value,
                    }))
                  }
                />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setShowPaymentStatusDialog(false)}
            >
              Cancel
            </Button>
            <Button
              onClick={handleUpdatePaymentStatus}
              disabled={
                updatingPaymentStatus ||
                (selectedInvoice?.type !== "inbound" &&
                  ((isPaymentAmountRequired && !paymentStatusForm.amountPaid) ||
                    paymentAmountExceedsTotal))
              }
            >
              {updatingPaymentStatus ? "Updating..." : "Update Status"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
