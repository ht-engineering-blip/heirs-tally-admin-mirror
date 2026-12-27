'use client'

import { useEffect, useRef } from 'react'
import { openLiveUpdates } from '@/lib/api/live-updates'
import { API_WS_URL } from '@/lib/envData'

export interface InvoiceStatusChangedData {
  direction: 'outbound' | 'inbound'
  invoiceId: string
  irn: string
  status: string
  workflowState: Record<string, boolean>
  lastJobError: {
    action: string
    error: string
    failureCategory: string | null
    errorCode: string | null
    failedAt: string | null
  } | null
  updatedAt: string | null
}

export interface WorkflowStepData {
  direction: 'outbound' | 'inbound'
  jobChainId: string
  webhookEventId: string
  eventType: string
  irn: string | null
  action: string
  stepIndex: number
  totalSteps: number
  nextAction: string | null
  error: string | null
  failureCategory: string | null
}

interface RealtimeEvent<TType extends string, TData> {
  id: string
  type: TType
  tenantId: string
  occurredAt: string
  data: TData
}

interface UseRealtimeInvoicesOptions {
  /** Only connect when true — e.g. once the session is authenticated. */
  enabled: boolean
  onInvoiceStatusChanged?: (event: RealtimeEvent<'invoice.status.changed', InvoiceStatusChangedData>) => void
  onWorkflowStepCompleted?: (event: RealtimeEvent<'workflow.step.completed', WorkflowStepData>) => void
  onWorkflowStepFailed?: (event: RealtimeEvent<'workflow.step.failed', WorkflowStepData>) => void
  onWorkflowCompleted?: (event: RealtimeEvent<'workflow.completed', WorkflowStepData>) => void
}

/**
 * Opens `wss://<API host>/v1/realtime` and dispatches invoice/workflow events
 * as they arrive, so invoice lists and detail views can refetch instead of
 * polling. No-ops when `NEXT_PUBLIC_API_WS_URL` isn't set, or once disabled
 * (e.g. logged out) rather than leaving a stale socket open.
 */
export function useRealtimeInvoices({
  enabled,
  onInvoiceStatusChanged,
  onWorkflowStepCompleted,
  onWorkflowStepFailed,
  onWorkflowCompleted,
}: UseRealtimeInvoicesOptions): void {
  // Keep latest callbacks in refs so reconnect logic doesn't need them as deps.
  const callbacksRef = useRef({
    onInvoiceStatusChanged,
    onWorkflowStepCompleted,
    onWorkflowStepFailed,
    onWorkflowCompleted,
  })
  callbacksRef.current = {
    onInvoiceStatusChanged,
    onWorkflowStepCompleted,
    onWorkflowStepFailed,
    onWorkflowCompleted,
  }

  useEffect(() => {
    if (!enabled || !API_WS_URL) return

    return openLiveUpdates('tenants', (event) => {
      switch (event.type) {
        case 'invoice.status.changed':
          callbacksRef.current.onInvoiceStatusChanged?.(event)
          break
        case 'workflow.step.completed':
          callbacksRef.current.onWorkflowStepCompleted?.(event)
          break
        case 'workflow.step.failed':
          callbacksRef.current.onWorkflowStepFailed?.(event)
          break
        case 'workflow.completed':
          callbacksRef.current.onWorkflowCompleted?.(event)
          break
        default:
          break
      }
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled])
}
