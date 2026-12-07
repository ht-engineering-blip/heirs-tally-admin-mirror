export const APP_ENV = process.env.NEXT_PUBLIC_APP_ENV || 'production'

// Base WS URL for the realtime invoice feed (`wss://<API host>/v1/realtime`).
// The browser connects to the API host directly — unlike the rest of the
// tenant API, which goes through this app's own `/api/v1/tenants` proxy route
// (a plain HTTP fetch forwarder that can't handle a WebSocket upgrade).
// Same host as the HTTP API (API_BASE_URL, exposed to the client bundle via
// next.config.js), with the scheme swapped to wss:/ws:.
export const API_WS_URL = process.env.API_BASE_URL
  ? process.env.API_BASE_URL.replace(/^http/, 'ws') + '/v1/realtime'
  : ''

// Where the tenant's "Support" sidebar link sends them — kept out of code
// since this is expected to change (e.g. a different support portal per
// environment, or the URL moving entirely). Empty means the link is hidden
// rather than pointing nowhere.
export const SUPPORT_LOGIN_URL = process.env.NEXT_PUBLIC_SUPPORT_LOGIN_URL || ''