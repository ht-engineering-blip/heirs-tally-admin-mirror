import { Elysia } from 'elysia'
import { API_BASE_URL } from '@/lib/api/base-url'

// Platform admin login and password reset. Monitoring data is read through the
// /api/v1/admin proxy, which forwards the admin's own token.
const platformAdminRoutes = new Elysia({ prefix: '/platform-admin' })
  .all('/*', async ({ request, path }) => {
    try {
      // Extract the path after /api/v1/platform-admin
      const apiPath = path.replace('/api/v1/platform-admin', '')

      const url = new URL(request.url)
      const searchParams = url.searchParams.toString()

      const targetUrl = `${API_BASE_URL}${apiPath}${searchParams ? `?${searchParams}` : ''}`

      let bearerToken: string | undefined

      const authHeader = request.headers.get('Authorization')
      if (authHeader?.startsWith('Bearer ')) {
        bearerToken = authHeader.slice(7)
      }

      // Get request body if present
      let body: string | undefined
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        body = await request.text()
      }

      // Forward the request to the platform admin API. Explicit Accept keeps
      // this dashboard getting JSON back regardless of a tenant's own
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
      })

      const responseText = await response.text()

      let data: any
      try {
        data = responseText ? JSON.parse(responseText) : {}
      } catch {
        console.error('Non-JSON response from upstream:', responseText.slice(0, 500))
        data = { error: 'The server is currently unreachable. Please try again later.' }
      }

      return new Response(JSON.stringify(data), {
        status: response.status,
        headers: { 'Content-Type': 'application/json' },
      })
    } catch (error) {
      console.error('Elysia platform-admin proxy error:', error)
      return new Response(
        JSON.stringify({
          error: 'Proxy error',
          message: error instanceof Error ? error.message : 'Unknown error',
          statusCode: 500,
        }),
        {
          status: 500,
          headers: { 'Content-Type': 'application/json' },
        }
      )
    }
  })

export default platformAdminRoutes
