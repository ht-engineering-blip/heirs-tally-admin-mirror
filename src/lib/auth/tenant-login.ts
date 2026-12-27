// Server-side only. A company user's login token is kept in an HttpOnly cookie that page
// scripts cannot read. The tenant proxy adds it to requests and takes it out of replies.

const LOGIN_COOKIE = 'tally_login'
/** Where the token was kept before, readable by page scripts. It is removed and never used. */
const OLD_COOKIE = 'access_token'
const SEVEN_DAYS = 7 * 24 * 60 * 60

/** The backend replies whose token signs this browser in. */
const SIGN_IN_PATHS = /^\/v1\/(auth(\/(team-member|set-password|refresh))?|team\/accept-invite\/[^/]+)\/?$/

const readCookie = (request: Request, name: string) =>
  request.headers.get('Cookie')?.match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`))?.[1]

const loginCookie = (request: Request, value: string, maxAge: number) => {
  const protocol = request.headers.get('x-forwarded-proto') ?? new URL(request.url).protocol
  const secure = protocol.startsWith('https') ? '; Secure' : ''
  return `${LOGIN_COOKIE}=${value}; Path=/api/v1/tenants; Max-Age=${maxAge}; HttpOnly; SameSite=Strict${secure}`
}

/** The login token of the company user who sent a request. */
export const readTenantToken = (request: Request) => readCookie(request, LOGIN_COOKIE)

/** Whether another site made the visitor's browser send a request that changes something. */
export function isFromAnotherSite(request: Request): boolean {
  const site = request.headers.get('Sec-Fetch-Site')
  return request.method !== 'GET' && request.method !== 'HEAD' && (site === 'cross-site' || site === 'same-site')
}

/** Takes the login token out of a backend reply, so the browser never receives it. */
export function takeLoginToken(reply: any): string | undefined {
  const holder = [reply?.data, reply].find((part) => part?.tokenType === 'Bearer' && typeof part.token === 'string')
  if (!holder) return undefined
  const { token } = holder
  delete holder.token
  return token
}

/**
 * The cookies to send with a reply: saves a new login, and removes one that was signed
 * out or can no longer be renewed.
 *
 * @param request - The browser's request.
 * @param path - The backend path.
 * @param status - The reply's status.
 * @param token - The login token the backend returned, if any.
 */
export function tenantCookies(request: Request, path: string, status: number, token?: string): string[] {
  const cookies: string[] = []
  if (token && SIGN_IN_PATHS.test(path)) {
    cookies.push(loginCookie(request, token, SEVEN_DAYS))
  } else if (isSignOut(path) || (path === '/v1/auth/refresh' && status === 401)) {
    cookies.push(loginCookie(request, '', 0))
  }
  if (readCookie(request, OLD_COOKIE)) cookies.push(`${OLD_COOKIE}=; Path=/; Max-Age=0`)
  return cookies
}

export const isSignOut = (path: string) => path === '/v1/auth/sign-out'
