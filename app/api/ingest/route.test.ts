// app/api/ingest/route.test.ts
import { describe, it, expect, vi } from 'vitest'
import { NextRequest } from 'next/server'

vi.hoisted(() => { process.env.INGEST_PROXY = 'http://localhost:3128' })

vi.mock('@/lib/admin-auth', () => ({ requireAdmin: async () => null }))

vi.mock('next/server', async (importOriginal) => ({
  ...await importOriginal<typeof import('next/server')>(),
  after: vi.fn(),
}))

const mockInsert = { values: vi.fn().mockReturnThis(), run: vi.fn() }
const mockUpdate = { set: vi.fn().mockReturnThis(), where: vi.fn().mockReturnThis(), run: vi.fn() }

vi.mock('@/lib/db', () => ({
  db: {
    insert: vi.fn().mockReturnValue(mockInsert),
    update: vi.fn().mockReturnValue(mockUpdate),
    select: vi.fn().mockReturnValue({
      from: vi.fn().mockReturnThis(),
      where: vi.fn().mockResolvedValue([{ id: 'vid1', status: 'ready', sourceUrl: 'http://ig.com' }]),
    }),
  },
}))
vi.mock('@/lib/media/cleanup', () => ({ ingestMediaRefs: vi.fn(), removeIngestFiles: vi.fn() }))
vi.mock('@/lib/media/ytdlp', () => ({ downloadVideo: vi.fn().mockResolvedValue({ mediaPath: '/data/media/vid1.mp4' }) }))
vi.mock('@/lib/media/ffmpeg', () => ({
  extractSceneFrames: vi.fn().mockResolvedValue(['/data/frames/vid1/0001.jpg']),
  generateVideoThumbnail: vi.fn().mockResolvedValue(undefined),
}))
vi.mock('@paralleldrive/cuid2', () => ({ createId: () => 'vid-new-id' }))

describe('POST /api/ingest', () => {
  it('returns 400 without url', async () => {
    const { POST } = await import('./route')
    const req = new NextRequest('http://localhost/api/ingest', {
      method: 'POST',
      body: JSON.stringify({}),
      headers: { 'Content-Type': 'application/json' },
    })
    const res = await POST(req)
    expect(res.status).toBe(400)
  })

  it('returns 202 with id on valid url', async () => {
    const { POST } = await import('./route')
    const req = new NextRequest('http://localhost/api/ingest', {
      method: 'POST',
      body: JSON.stringify({ url: 'https://instagram.com/reel/test' }),
      headers: { 'Content-Type': 'application/json' },
    })
    const res = await POST(req)
    expect(res.status).toBe(202)
    const data = await res.json()
    expect(data.id).toBe('vid-new-id')

    const blocked = await POST(new NextRequest('http://localhost/api/ingest', {
      method: 'POST', body: JSON.stringify({ url: 'https://youtu.be/next' }),
    }))
    expect(blocked.status).toBe(429)
    const { after } = await import('next/server')
    const { extractSceneFrames } = await import('@/lib/media/ffmpeg')
    vi.mocked(extractSceneFrames).mockRejectedValueOnce(new Error('No decoder'))
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const task = vi.mocked(after).mock.calls[0][0]
      if (typeof task !== 'function') throw new Error('Expected a scheduled job')
      await task()
      // Flag must reset after a failed job or every later ingest would 429.
      expect(globalThis.snapbookIngestActive).toBe(false)
      const { removeIngestFiles } = await import('@/lib/media/cleanup')
      expect(removeIngestFiles).toHaveBeenCalledWith('vid-new-id', undefined)
      expect(mockUpdate.set).toHaveBeenCalledWith({
        status: 'error', errorMsg: 'Scene extraction failed. Check the server log for details.',
      })
    } finally {
      log.mockRestore()
    }
  })
})
