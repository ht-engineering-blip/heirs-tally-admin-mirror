/**
 * Who may use the /api/v1/admin proxy.
 *
 * The proxy forwards each request with the signed-in admin's own backend token
 * and the backend enforces what they may do. This check refuses everyone else
 * before anything is forwarded. The role is safe to trust because the backend
 * confirmed it at sign-in.
 */

export type ProxyRole = 'SUPER_ADMIN' | 'PLATFORM_ADMIN' | 'BUSINESS_ADMIN' | 'BUSINESS_TEAM_MEMBER'

/** Upstream paths a PLATFORM_ADMIN may reach (the monitoring dashboard only). */
const PLATFORM_ADMIN_PREFIXES = ['/v1/monitoring/']
/** Gives a pass for live updates; the backend checks the monitoring permission when it is used. */
const LIVE_PASS_PATH = '/v1/realtime/ticket'

/**
 * Normalises the upstream path the same way fetch() will, so tricks such as
 * `/v1/monitoring/../tenants` or encoded dots are judged by where they really go.
 *
 * @param apiPath - The path after /api/v1/admin.
 * @returns The normalised path.
 */
export function normaliseUpstreamPath(apiPath: string): string {
  return new URL(apiPath, 'http://upstream.invalid').pathname
}

/**
 * Decides whether a session may forward this request through the admin proxy.
 *
 * @param role - The signed-in user's role, or undefined when not signed in.
 * @param apiPath - The path after /api/v1/admin.
 * @returns 'ok', 'unauthenticated' (401) or 'forbidden' (403).
 */
export function checkAdminProxyAccess(
  role: string | undefined,
  apiPath: string,
): 'ok' | 'unauthenticated' | 'forbidden' {
  if (!role) return 'unauthenticated'
  if (role === 'SUPER_ADMIN') return 'ok'
  if (role === 'PLATFORM_ADMIN') {
    const path = normaliseUpstreamPath(apiPath)
    const allowed = path === LIVE_PASS_PATH || PLATFORM_ADMIN_PREFIXES.some((prefix) => path.startsWith(prefix))
    return allowed ? 'ok' : 'forbidden'
  }
  return 'forbidden'
}
