// @vitest-environment node
import { describe, it, expect, vi } from 'vitest'
import { NextRequest } from 'next/server'

vi.mock('@/lib/admin-auth', () => ({ requireAdmin: async () => null }))
vi.mock('@/lib/db', () => ({
  db: { select: () => ({ from: () => ({ where: () => ({ get: () => ({ status: 'ready', mediaPath: '/data/media/v.mp4' }) }) }) }) },
}))
vi.mock('@/lib/paths', () => ({ mediaRef: (p: string) => p, existingStorageFile: async () => '/tmp/v.mp4' }))
vi.mock('@/lib/media/ffmpeg', () => ({ extractFrameAt: vi.fn().mockRejectedValue(new Error('No frame at this time')) }))

describe('POST /api/ingest/[id]/capture', () => {
  it('returns 422 and releases the capture lock when ffmpeg yields no frame', async () => {
    const { POST } = await import('./route')
    const res = await POST(new NextRequest('http://localhost/x', { method: 'POST', body: JSON.stringify({ timeMs: 1000 }) }),
      { params: Promise.resolve({ id: 'v1' }) })
    expect(res.status).toBe(422)
    expect(globalThis.snapbookCaptureId).toBeUndefined()
  })
})
