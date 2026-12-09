'use client'

import { useEffect, useRef } from 'react'
import Cookies from 'js-cookie'
import { API_WS_URL } from '@/lib/envData'
import type { InvoiceStatusChangedData, WorkflowStepData } from './use-realtime-invoices'

const PING_INTERVAL_MS = 30_000
const RECONNECT_DELAYS_MS = [1_000, 2_000, 5_000, 10_000, 30_000]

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
 * host>/v1/realtime` with a platform-admin token (monitoring permission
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

    let socket: WebSocket | null = null
    let pingInterval: ReturnType<typeof setInterval> | null = null
    let reconnectTimeout: ReturnType<typeof setTimeout> | null = null
    let reconnectAttempt = 0
    let stopped = false

    const connect = () => {
      const token = Cookies.get('access_token')
      if (!token) return

      const url = tenantId ? `${API_WS_URL}?tenantId=${encodeURIComponent(tenantId)}` : API_WS_URL
      socket = new WebSocket(url, ['bearer', token])

      socket.addEventListener('open', () => {
        reconnectAttempt = 0
        pingInterval = setInterval(() => {
          socket?.send(JSON.stringify({ type: 'ping' }))
        }, PING_INTERVAL_MS)
      })

      socket.addEventListener('message', (message) => {
        let event: any
        try {
          event = JSON.parse(message.data)
        } catch {
          return
        }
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

      const scheduleReconnect = () => {
        if (stopped) return
        const delay = RECONNECT_DELAYS_MS[Math.min(reconnectAttempt, RECONNECT_DELAYS_MS.length - 1)]
        reconnectAttempt += 1
        reconnectTimeout = setTimeout(connect, delay)
      }

      socket.addEventListener('close', () => {
        if (pingInterval) clearInterval(pingInterval)
        scheduleReconnect()
      })

      socket.addEventListener('error', () => {
        socket?.close()
      })
    }

    connect()

    return () => {
      stopped = true
      if (pingInterval) clearInterval(pingInterval)
      if (reconnectTimeout) clearTimeout(reconnectTimeout)
      socket?.close()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, tenantId])
}
