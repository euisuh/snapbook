import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import AddTipForm from './AddTipForm'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))

afterEach(() => vi.unstubAllGlobals())

it('loads saved fields and PATCHes edits without uploading media', async () => {
  const category = { id: 'color', name: 'Color', isPreset: true }
  const fetchMock = vi.fn(async (url: string) => Response.json(url === '/api/categories' ? [category] : { ok: true }))
  vi.stubGlobal('fetch', fetchMock)
  const onSuccess = vi.fn()
  render(<AddTipForm tip={{
    id: 'one', title: 'Original', notes: 'Old notes', mediaType: 'screenshot', mediaPath: '/data/media/a.jpg',
    thumbPath: null, videoId: null, sourceUrl: null, frameTimeMs: null, status: 'ready', createdAt: 0,
    categories: [category],
  }} onSuccess={onSuccess} />)
  const user = userEvent.setup()
  const title = screen.getByLabelText('Title')
  const notes = screen.getByLabelText('Notes (optional)')
  expect(title).toHaveValue('Original')
  expect(notes).toHaveValue('Old notes')
  const checkbox = await screen.findByRole('checkbox', { name: 'Color' })
  expect(checkbox).toBeChecked()
  await user.clear(title)
  await user.type(title, 'Updated')
  await user.clear(notes)
  await user.click(checkbox)
  await user.click(screen.getByRole('button', { name: 'Save changes' }))
  await waitFor(() => expect(onSuccess).toHaveBeenCalledOnce())
  expect(fetchMock).toHaveBeenLastCalledWith('/api/tips/one', {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: 'Updated', notes: null, categoryIds: [] }),
  })
  expect(fetchMock).toHaveBeenCalledTimes(2)
})
