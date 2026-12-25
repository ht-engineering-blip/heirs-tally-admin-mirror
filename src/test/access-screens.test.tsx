// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NrsOAuthStep } from '@/components/onboarding/NrsOAuthStep'
import { TenantCombobox } from '@/components/shared/TenantCombobox'

const { firsOAuth, session } = vi.hoisted(() => ({
  firsOAuth: vi.fn(),
  session: { isSuperAdmin: false },
}))
vi.stubGlobal('React', React)
vi.mock('@/lib/api/tenant-api', () => ({ createTenantApi: () => ({ firsOAuth }) }))
vi.mock('@/lib/api/client', () => ({ getAdminApiClient: vi.fn() }))
vi.mock('@/hooks/use-session', () => ({ useSession: () => session }))
vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)

let root: Root
let page: HTMLElement
beforeEach(() => {
  page = document.body.appendChild(document.createElement('div'))
  root = createRoot(page)
})
afterEach(async () => {
  await act(async () => root.unmount())
  page.remove()
})

const show = (element: React.ReactElement) => act(async () => root.render(element))
const type = (input: HTMLInputElement, value: string) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })

describe('NRS sign-in', () => {
  it('shows a new business that it is waiting for approval, not an error', async () => {
    const message = 'Your account is waiting for approval.'
    firsOAuth.mockResolvedValue({ data: null, error: { value: { code: 'TENANT_PENDING_APPROVAL', error: message, message } } })
    const onStepComplete = vi.fn()
    await show(<NrsOAuthStep tenantId="t1" onStepComplete={onStepComplete} />)
    await type(page.querySelector('input[name="email"]')!, 'a@b.ng')
    await type(page.querySelector('input[name="password"]')!, 'pw')
    await act(async () => {
      page.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
      await new Promise((done) => setTimeout(done, 50))
    })
    expect(firsOAuth).toHaveBeenCalled()
    expect(page.textContent).toContain('Waiting for approval')
    expect(page.textContent).toContain(message)
    expect(page.querySelector('form')).toBeNull()
    expect(onStepComplete).not.toHaveBeenCalled()
  })
})

describe('tenant picker', () => {
  it('lets a platform admin type a tenant ID', async () => {
    session.isSuperAdmin = false
    const onChange = vi.fn()
    await show(<TenantCombobox value="" onChange={onChange} />)
    const input = page.querySelector<HTMLInputElement>('input[aria-label="Tenant ID"]')!
    await type(input, ' tenant-1 ')
    expect(onChange).not.toHaveBeenCalled()
    await act(async () => input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })))
    expect(onChange).toHaveBeenCalledWith('tenant-1')
  })

  it('keeps the search for super admins', async () => {
    session.isSuperAdmin = true
    await show(<TenantCombobox value="" onChange={vi.fn()} />)
    expect(page.querySelector('[role="combobox"]')).not.toBeNull()
    expect(page.querySelector('input[aria-label="Tenant ID"]')).toBeNull()
  })
})
