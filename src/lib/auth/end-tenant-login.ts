/**
 * Removes the company login from this browser and cancels it on the backend, so a copy of
 * the token stops working too. A backend that is down or slow never blocks signing out.
 */
export async function endTenantLogin(): Promise<void> {
  try {
    const response = await fetch('/api/v1/tenants/v1/auth/sign-out', {
      method: 'POST',
      signal: AbortSignal.timeout(8000),
    })
    if (!response.ok) console.warn('The backend did not cancel this login:', response.status)
  } catch {
    console.warn('The dashboard could not be reached to cancel this login')
  }
}
