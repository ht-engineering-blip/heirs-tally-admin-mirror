'use client'

import { useEffect, useRef } from 'react'
import { openLiveUpdates } from '@/lib/api/live-updates'
import { API_WS_URL } from '@/lib/envData'
import type { InvoiceStatusChangedData, WorkflowStepData } from './use-realtime-invoices'

interface RealtimeEvent<TType extends string, TData> {
  id: string
  type: TType
  tenantId: string
  occurredAt: string
  data: TData
}

interface UseRealtimeAdminInvoicesOptions {
  /** Only connect when true — e.g. once the admin has the monitoring permission. */
  enabled: boolean
  /** Scope the socket to one tenant's events (e.g. a company page); omit for every tenant's. */
  tenantId?: string
  onInvoiceStatusChanged?: (event: RealtimeEvent<'invoice.status.changed', InvoiceStatusChangedData>) => void
  onWorkflowStepCompleted?: (event: RealtimeEvent<'workflow.step.completed', WorkflowStepData>) => void
  onWorkflowStepFailed?: (event: RealtimeEvent<'workflow.step.failed', WorkflowStepData>) => void
  onWorkflowCompleted?: (event: RealtimeEvent<'workflow.completed', WorkflowStepData>) => void
}

/**
 * Admin-side counterpart to `useRealtimeInvoices` — opens `wss://<API
 * host>/v1/realtime` as the signed-in admin (monitoring permission
 * required server-side; other admins get 403) and, unlike the tenant hook,
 * can filter to one tenant via `?tenantId=`.
 */
export function useRealtimeAdminInvoices({
  enabled,
  tenantId,
  onInvoiceStatusChanged,
  onWorkflowStepCompleted,
  onWorkflowStepFailed,
  onWorkflowCompleted,
}: UseRealtimeAdminInvoicesOptions): void {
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

    return openLiveUpdates('admin', (event) => {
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
    }, tenantId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, tenantId])
}
