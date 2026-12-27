import { Elysia } from 'elysia'
import { API_BASE_URL } from '@/lib/api/base-url'
import { isFromAnotherSite, isSignOut, readTenantToken, takeLoginToken, tenantCookies } from '@/lib/auth/tenant-login'
import { normaliseUpstreamPath } from './admin-proxy-access'

const json = (data: unknown, status: number, cookies: string[] = []) => {
  const headers = new Headers({ 'Content-Type': 'application/json' })
  cookies.forEach((cookie) => headers.append('Set-Cookie', cookie))
  return new Response(JSON.stringify(data), { status, headers })
}

const tenantRoutes = new Elysia({ prefix: '/tenants' })
  .all('/*', async ({ request, path }) => {
    if (isFromAnotherSite(request)) return json({ error: 'Forbidden', statusCode: 403 }, 403)

    // The path after /api/v1/tenants
    const apiPath = normaliseUpstreamPath(path.replace('/api/v1/tenants', ''))
    const signingOut = isSignOut(apiPath)

    try {

      const url = new URL(request.url)
      const searchParams = url.searchParams.toString()

      // Build the target URL to the tenant API
      const targetUrl = `${API_BASE_URL}${apiPath}${searchParams ? `?${searchParams}` : ''}`

      // The login comes from the HttpOnly cookie. Only the set-password page sends its own
      // token: the one from the emailed link.
      const linkToken = apiPath === '/v1/auth/set-password' && request.headers.get('Authorization')?.match(/^Bearer (.+)$/)?.[1]
      const bearerToken = linkToken || readTenantToken(request)
      if (signingOut && !bearerToken) return json({ success: true }, 200, tenantCookies(request, apiPath, 200))

      // Get request body if present
      let body: string | undefined
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        body = await request.text()
      }

      // Forward the request to the tenant API. Explicit Accept keeps this
      // dashboard getting JSON back regardless of a tenant's own
      // config.responseFormat (XML) setting — the backend only honors that
      // setting when the caller sends no Accept of its own.
      const response = await fetch(targetUrl, {
        method: request.method,
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          ...(bearerToken && { Authorization: `Bearer ${bearerToken}` }),
        },
        body,
        // The browser waits 8 seconds for a sign-out, and needs this reply to drop its cookie.
        signal: signingOut ? AbortSignal.timeout(5000) : undefined,
      })

      const contentType = response.headers.get('content-type') || ''

      // A deliberately non-JSON success response (e.g. the export download
      // route's text/csv body) — forward it byte-for-byte with its own
      // content-type/disposition instead of trying to JSON.parse it.
      if (!contentType.includes('application/json')) {
        const rawBody = await response.text()
        const headers: Record<string, string> = { 'Content-Type': contentType || 'application/octet-stream' }
        const disposition = response.headers.get('content-disposition')
        if (disposition) headers['Content-Disposition'] = disposition
        return new Response(rawBody, { status: response.status, headers })
      }

      const responseText = await response.text()

      let data: any
      try {
        data = responseText ? JSON.parse(responseText) : {}
      } catch {
        console.error('Non-JSON response from upstream:', responseText.slice(0, 500))
        data = { error: 'The server is currently unreachable. Please try again later.' }
      }

      const loginToken = takeLoginToken(data)
      return json(data, response.status, tenantCookies(request, apiPath, response.status, loginToken))
    } catch (error) {
      console.error('Elysia tenant proxy error:', error)
      const message = error instanceof Error ? error.message : 'Unknown error'
      return json({ error: 'Proxy error', message, statusCode: 500 }, 500, tenantCookies(request, apiPath, 500))
    }
  })

export default tenantRoutes
