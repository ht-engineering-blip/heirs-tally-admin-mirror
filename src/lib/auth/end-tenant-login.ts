import Cookies from 'js-cookie'

/**
 * Removes the company login from this browser and cancels it on the backend, so a copy of
 * the token stops working too. A backend that is down or slow never blocks signing out.
 */
export async function endTenantLogin(): Promise<void> {
  const token = Cookies.get('access_token')
  Cookies.remove('access_token', { path: '/' })
  if (!token) return
  try {
    const response = await fetch('/api/v1/tenants/v1/auth/sign-out', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(5000),
    })
    if (!response.ok) console.warn('The backend did not cancel this login:', response.status)
  } catch {
    console.warn('The backend could not be reached to cancel this login')
  }
}
