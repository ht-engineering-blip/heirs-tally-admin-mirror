// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DeletePlatformAdminDialog } from '@/views/admin/DeletePlatformAdminDialog'
import type { PlatformAdminSummary } from '@/types/platform-admin'

const { success, failure } = vi.hoisted(() => ({ success: vi.fn(), failure: vi.fn() }))
vi.mock('sonner', () => ({ toast: { success, error: failure } }))
vi.stubGlobal('React', React)
vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)

const account = {
  userId: 'user/1',
  email: 'Ada@example.com',
  firstName: 'Ada',
  lastName: 'Test',
  status: 'active',
  modulePermissions: [],
} as unknown as PlatformAdminSummary

let root: Root
const request = vi.fn()
const onClose = vi.fn()
const onDeleted = vi.fn()

beforeEach(async () => {
  vi.clearAllMocks()
  vi.stubGlobal('fetch', request)
  request.mockResolvedValue({ ok: true, json: async () => ({ success: true, data: { deleted: true } }) })
  root = createRoot(document.body.appendChild(document.createElement('div')))
  await act(async () =>
    root.render(<DeletePlatformAdminDialog account={account} onClose={onClose} onDeleted={onDeleted} />)
  )
})
afterEach(async () => {
  await act(async () => root.unmount())
  document.body.innerHTML = ''
})

const button = (text: string) =>
  [...document.querySelectorAll('button')].find((item) => item.textContent === text) as HTMLButtonElement
const type = (value: string) =>
  act(async () => {
    const input = document.querySelector('#confirm-email') as HTMLInputElement
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
const submit = () =>
  act(async () => {
    document.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
  })

describe('deleting a platform admin', () => {
  it('warns that it is final and needs the exact email first', async () => {
    expect(document.body.textContent).toContain('This cannot be undone')
    expect(button('Delete permanently').disabled).toBe(true)
    await type('someone@example.com')
    expect(button('Delete permanently').disabled).toBe(true)
    await submit()
    expect(request).not.toHaveBeenCalled()
  })

  it('deletes that account once the email matches', async () => {
    await type(' ada@example.com ')
    expect(button('Delete permanently').disabled).toBe(false)
    await submit()
    expect(request).toHaveBeenCalledTimes(1)
    const [url, options] = request.mock.calls[0]
    expect(new URL(url).pathname).toBe('/api/v1/admin/v1/admin/platform-users/user%2F1')
    expect(options.method).toBe('DELETE')
    expect(onDeleted).toHaveBeenCalledTimes(1)
    expect(success).toHaveBeenCalled()
  })

  it('shows the reason and stays open when the server refuses', async () => {
    request.mockResolvedValue({ ok: false, json: async () => ({ success: false, error: 'Super admin access is required' }) })
    await type(account.email)
    await submit()
    expect(failure).toHaveBeenCalledWith('Super admin access is required')
    expect(onDeleted).not.toHaveBeenCalled()
    expect(button('Delete permanently').disabled).toBe(false)
  })

  it('cancels without deleting', async () => {
    await act(async () => button('Cancel').click())
    expect(onClose).toHaveBeenCalled()
    expect(request).not.toHaveBeenCalled()
  })
})
