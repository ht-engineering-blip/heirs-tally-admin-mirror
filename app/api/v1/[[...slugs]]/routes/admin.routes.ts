import { Elysia } from 'elysia'
import { auth } from '@/lib/auth/auth'
import { checkAdminProxyAccess, normaliseUpstreamPath } from './admin-proxy-access'

const API_BASE_URL = process.env.API_BASE_URL || 'https://middleware.heirstechnologies.com'

const jsonError = (status: number, error: string) =>
  new Response(JSON.stringify({ error, statusCode: status }), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })

const adminRoutes = new Elysia({ prefix: '/admin' })
  .all('/*', async ({ request, path }) => {
    // Extract the path after /api/v1/admin
    const apiPath = path.replace('/api/v1/admin', '')

    // This proxy adds the master admin key, so only signed-in admins may use it.
    const session = await auth()
    const access = checkAdminProxyAccess(session?.user?.role as string | undefined, apiPath)
    if (access === 'unauthenticated') return jsonError(401, 'Unauthorized')
    if (access === 'forbidden') return jsonError(403, 'Forbidden')

    try {
      const url = new URL(request.url)
      const searchParams = url.searchParams.toString()
      const targetUrl = `${API_BASE_URL}${normaliseUpstreamPath(apiPath)}${searchParams ? `?${searchParams}` : ''}`
      // Get request body if present
      let body: string | undefined
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        body = await request.text()
      }
      
      // Forward the request to the admin API. Explicit Accept keeps this
      // dashboard getting JSON back regardless of a tenant's own
      // config.responseFormat (XML) setting — the backend only honors that
      // setting when the caller sends no Accept of its own.
      const response = await fetch(targetUrl, {
        method: request.method,
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          // Forward authorization if present
          ...(process.env.ADMIN_API_KEY && {
            'x-admin-key': process.env.ADMIN_API_KEY!,
          }),
        },
        body,
      })

      const contentType = response.headers.get('content-type') || ''

      // A deliberately non-JSON success response (e.g. the export download
      // route's text/csv body) — forward it byte-for-byte with its own
      // content-type/disposition instead of trying to JSON.parse it.
      if (!contentType.includes('application/json')) {
        const body = await response.text()
        const headers: Record<string, string> = { 'Content-Type': contentType || 'application/octet-stream' }
        const disposition = response.headers.get('content-disposition')
        if (disposition) headers['Content-Disposition'] = disposition
        return new Response(body, { status: response.status, headers })
      }

      // Get the response text first to handle both JSON and non-JSON responses
      const responseText = await response.text()

      // Try to parse as JSON, but if it fails the upstream returned something
      // non-JSON (e.g. an HTML gateway error page) — don't forward that raw
      // body to the client, it can be huge and unreadable in an Alert/toast.
      let data: any
      try {
        data = responseText ? JSON.parse(responseText) : {}
      } catch {
        console.error('Non-JSON response from upstream:', responseText.slice(0, 500))
        data = { error: 'The server is currently unreachable. Please try again later.' }
      }

      // Return the API response as-is, preserving status code and error structure
      return new Response(JSON.stringify(data), {
        status: response.status,
        headers: {
          'Content-Type': 'application/json',
        },
      })
    } catch (error) {
      // Only catch actual network/parsing errors, not HTTP error responses
      console.error('Elysia proxy error:', error)
      return new Response(
        JSON.stringify({ 
          error: 'Proxy error', 
          message: error instanceof Error ? error.message : 'Unknown error',
          statusCode: 500
        }),
        {
          status: 500,
          headers: {
            'Content-Type': 'application/json',
          },
        }
      )
    }
  })

export default adminRoutes