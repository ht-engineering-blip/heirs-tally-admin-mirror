'use client'

import { fetchWithRefresh } from './client'
import { API_WS_URL } from '@/lib/envData'

const PING_INTERVAL_MS = 30_000
const RECONNECT_DELAYS_MS = [1_000, 2_000, 5_000, 10_000, 30_000]
/** Asking again cannot help: not signed in, not allowed, or a backend without passes. */
const REFUSED = [401, 403, 404]

/** The proxy a pass is asked through: company users and admins have separate logins. */
export type LiveScope = 'tenants' | 'admin'

class PassRefused extends Error {}

/**
 * Gets a pass for one live connection. Those go straight to the backend, so they cannot
 * use the login cookie. The pass lasts 30 seconds and opens nothing else.
 */
export async function getLivePass(scope: LiveScope): Promise<string> {
  const send = scope === 'tenants' ? fetchWithRefresh : fetch
  const response = await send(`/api/v1/${scope}/v1/realtime/ticket`, { method: 'POST' })
  if (REFUSED.includes(response.status)) throw new PassRefused('Live updates are not available')
  const ticket = response.ok ? (await response.json())?.data?.ticket : undefined
  if (!ticket) throw new Error('Could not get a pass for live updates')
  return ticket
}

/**
 * Opens `wss://<API host>/v1/realtime` and keeps it open, with a new pass for each connection.
 *
 * @param scope - Who is connecting.
 * @param onEvent - Called with each event.
 * @param tenantId - For admins: only this company's events.
 * @returns A function that closes the connection.
 */
export function openLiveUpdates(scope: LiveScope, onEvent: (event: any) => void, tenantId?: string): () => void {
  let socket: WebSocket | null = null
  let ping: ReturnType<typeof setInterval> | undefined
  let retry: ReturnType<typeof setTimeout> | undefined
  let attempt = 0
  let stopped = false

  const reconnect = () => {
    if (stopped) return
    const delay = RECONNECT_DELAYS_MS[Math.min(attempt, RECONNECT_DELAYS_MS.length - 1)]
    attempt += 1
    retry = setTimeout(connect, delay)
  }

  async function connect() {
    let pass: string
    try {
      pass = await getLivePass(scope)
    } catch (error) {
      if (!(error instanceof PassRefused)) reconnect()
      return
    }
    if (stopped) return

    const url = tenantId ? `${API_WS_URL}?tenantId=${encodeURIComponent(tenantId)}` : API_WS_URL
    const current = new WebSocket(url, ['bearer', pass])
    socket = current
    current.addEventListener('open', () => {
      attempt = 0
      ping = setInterval(() => current.send(JSON.stringify({ type: 'ping' })), PING_INTERVAL_MS)
    })
    current.addEventListener('message', (message) => {
      if (stopped) return
      let event: any
      try {
        event = JSON.parse(message.data)
      } catch {
        return
      }
      onEvent(event)
    })
    current.addEventListener('close', () => {
      clearInterval(ping)
      reconnect()
    })
    current.addEventListener('error', () => current.close())
  }

  connect()

  return () => {
    stopped = true
    clearInterval(ping)
    clearTimeout(retry)
    socket?.close()
  }
}
