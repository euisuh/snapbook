import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import AdminPageClient from './AdminPageClient'

vi.mock('./AddTipForm', () => ({ default: () => null }))
afterEach(() => vi.unstubAllGlobals())

function mockTipPages() {
  const fetchTips = vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === 'DELETE') return Response.json({ ok: true })
    if (url.endsWith('page=2')) return Response.json([{ id: 'older', title: 'Older tip' }])
    return Response.json([{ id: 'recent', title: 'Recent tip' }], {
      headers: { Link: '</api/tips?page=2>; rel="next"' },
    })
  })
  vi.stubGlobal('fetch', fetchTips)
  return fetchTips
}

it('opens an older tip for editing from the next page', async () => {
  mockTipPages()
  const user = userEvent.setup()
  render(<AdminPageClient timeMs={0} />)
  await user.click(await screen.findByRole('button', { name: 'Next' }))
  expect(await screen.findByText('Older tip')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Edit' }))
  expect(screen.getByRole('heading', { name: 'Edit Tip' })).toBeVisible()
  expect(screen.getByRole('button', { name: 'Previous' })).toBeVisible()
})

it('returns to the previous page after deleting the last tip on a page', async () => {
  const fetchTips = mockTipPages()
  const user = userEvent.setup()
  render(<AdminPageClient timeMs={0} />)
  await user.click(await screen.findByRole('button', { name: 'Next' }))
  await user.click(await screen.findByRole('button', { name: 'Delete "Older tip"' }))
  expect(await screen.findByText('Recent tip')).toBeVisible()
  expect(fetchTips).toHaveBeenCalledWith('/api/tips/older', { method: 'DELETE' })
})
