import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { openLiveUpdates } from '@/lib/api/live-updates'
import { checkAdminProxyAccess } from '../../app/api/v1/[[...slugs]]/routes/admin-proxy-access'

vi.mock('@/lib/envData', () => ({ API_WS_URL: 'wss://api.test/v1/realtime' }))
vi.mock('next-auth/react', () => ({ signOut: vi.fn(async () => undefined) }))

const sockets: FakeSocket[] = []
class FakeSocket extends EventTarget {
  send = vi.fn()
  close = vi.fn()
  constructor(public url: string, public protocols: string[]) {
    super()
    sockets.push(this)
  }
}
const backend = vi.fn()
let passes = 0
const settle = () => vi.advanceTimersByTimeAsync(0)

beforeEach(() => {
  vi.useFakeTimers()
  sockets.length = 0
  passes = 0
  vi.stubGlobal('WebSocket', FakeSocket)
  vi.stubGlobal('fetch', backend)
  backend.mockReset().mockImplementation(async () => Response.json({ data: { ticket: `pass-${++passes}` } }))
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('live updates', () => {
  it('gets a new pass for every connection', async () => {
    const stop = openLiveUpdates('tenants', vi.fn())
    await settle()
    expect(backend).toHaveBeenCalledWith('/api/v1/tenants/v1/realtime/ticket', { method: 'POST' })
    expect(sockets[0]).toMatchObject({ url: 'wss://api.test/v1/realtime', protocols: ['bearer', 'pass-1'] })
    sockets[0].dispatchEvent(new Event('close'))
    await vi.advanceTimersByTimeAsync(1000)
    expect(sockets[1].protocols).toEqual(['bearer', 'pass-2'])
    stop()
  })

  it('passes events on, and connects admins through their own login', async () => {
    const onEvent = vi.fn()
    const stop = openLiveUpdates('admin', onEvent, 'tenant 1')
    await settle()
    expect(backend.mock.calls[0][0]).toBe('/api/v1/admin/v1/realtime/ticket')
    expect(sockets[0].url).toBe('wss://api.test/v1/realtime?tenantId=tenant%201')
    sockets[0].dispatchEvent(new MessageEvent('message', { data: '{"type":"workflow.completed"}' }))
    sockets[0].dispatchEvent(new MessageEvent('message', { data: 'not json' }))
    expect(onEvent.mock.calls).toEqual([[{ type: 'workflow.completed' }]])
    stop()
  })

  it('opens nothing when the page is left while the pass is on its way', async () => {
    openLiveUpdates('admin', vi.fn())()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(sockets).toHaveLength(0)
  })

  it('tries again after a failure, but not after a refusal', async () => {
    backend.mockRejectedValueOnce(new Error('down'))
    const stop = openLiveUpdates('admin', vi.fn())
    await vi.advanceTimersByTimeAsync(1000)
    expect(sockets).toHaveLength(1)
    stop()

    backend.mockReset().mockImplementation(async () => new Response('{}', { status: 404 }))
    openLiveUpdates('admin', vi.fn())
    await vi.advanceTimersByTimeAsync(120_000)
    expect(backend).toHaveBeenCalledTimes(1)
  })

  it('lets a platform admin ask for a pass and nothing next to it', () => {
    expect(checkAdminProxyAccess('PLATFORM_ADMIN', '/v1/realtime/ticket')).toBe('ok')
    expect(checkAdminProxyAccess('PLATFORM_ADMIN', '/v1/realtime/ticket/../../tenants')).toBe('forbidden')
    expect(checkAdminProxyAccess('BUSINESS_ADMIN', '/v1/realtime/ticket')).toBe('forbidden')
  })
})
