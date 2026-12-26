const DASHBOARD = 'http://dashboard.invalid'

/**
 * Where to go after login. `next` comes from the link, so anyone can write it: only a page
 * of this dashboard is accepted. It is read the way a browser reads it, because addresses
 * such as `//evil.com` and `/\evil.com` start with a slash and still lead to another site.
 */
export function pageAfterLogin(next: string | null): string {
  if (!next?.startsWith('/')) return '/dashboard'
  try {
    const { origin, pathname, search, hash } = new URL(next, DASHBOARD)
    if (origin !== DASHBOARD || pathname.startsWith('//')) return '/dashboard'
    return `${pathname}${search}${hash}`
  } catch {
    return '/dashboard'
  }
}
