import { describe, it, expect } from 'vitest'
import {
  checkAdminProxyAccess,
  normaliseUpstreamPath,
} from '../../app/api/v1/[[...slugs]]/routes/admin-proxy-access'

describe('admin proxy access', () => {
  it('rejects requests with no session', () => {
    expect(checkAdminProxyAccess(undefined, '/v1/tenants')).toBe('unauthenticated')
    expect(checkAdminProxyAccess('', '/v1/monitoring/companies/x')).toBe('unauthenticated')
  })

  it('lets a super admin reach any path', () => {
    expect(checkAdminProxyAccess('SUPER_ADMIN', '/v1/tenants')).toBe('ok')
    expect(checkAdminProxyAccess('SUPER_ADMIN', '/v1/admin/platform-users/1')).toBe('ok')
  })

  it('limits a platform admin to monitoring', () => {
    expect(checkAdminProxyAccess('PLATFORM_ADMIN', '/v1/monitoring/companies/abc')).toBe('ok')
    expect(checkAdminProxyAccess('PLATFORM_ADMIN', '/v1/tenants')).toBe('forbidden')
    expect(checkAdminProxyAccess('PLATFORM_ADMIN', '/v1/admin/platform-users')).toBe('forbidden')
  })

  it('is not fooled by path traversal', () => {
    expect(checkAdminProxyAccess('PLATFORM_ADMIN', '/v1/monitoring/../tenants')).toBe('forbidden')
    expect(checkAdminProxyAccess('PLATFORM_ADMIN', '/v1/monitoring/%2e%2e/tenants')).toBe('forbidden')
    expect(normaliseUpstreamPath('/v1/monitoring/../tenants')).toBe('/v1/tenants')
  })

  it('blocks business users entirely', () => {
    expect(checkAdminProxyAccess('BUSINESS_ADMIN', '/v1/tenants')).toBe('forbidden')
    expect(checkAdminProxyAccess('BUSINESS_TEAM_MEMBER', '/v1/monitoring/companies/x')).toBe('forbidden')
  })
})
