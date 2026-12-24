import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import LoginPage from './page'

const { push } = vi.hoisted(() => ({ push: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))

afterEach(() => {
  vi.unstubAllGlobals()
  window.history.replaceState(null, '', '/')
  push.mockClear()
})

it.each([
  ['/admin?clip=https%3A%2F%2Fyoutu.be%2Fcamera&timeMs=4200', '/admin?clip=https%3A%2F%2Fyoutu.be%2Fcamera&timeMs=4200'],
  ['//example.invalid/admin', '/admin'],
  ['/admin/../../outside', '/admin'],
  ['/admin@evil.com', '/admin'],
  ['//evil.com', '/admin'],
])('continues after successful login with next=%s', async (next, expected) => {
  window.history.replaceState(null, '', '/admin/login?' + new URLSearchParams({ next }))
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ ok: true })))
  render(<LoginPage />)
  const user = userEvent.setup()
  await user.type(screen.getByLabelText('Password'), 'test-password')
  await user.click(screen.getByRole('button', { name: 'Sign in' }))
  await waitFor(() => expect(push).toHaveBeenCalledWith(expected))
})
