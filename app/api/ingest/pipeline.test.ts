// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

vi.hoisted(() => {
  process.env.INGEST_PROXY = 'http://localhost:3128'
  process.env.DATABASE_URL = ':memory:'
})
vi.mock('@/lib/admin-auth', () => ({ requireAdmin: async () => null }))

const jobs: Array<() => Promise<void>> = []
vi.mock('next/server', async (importOriginal) => ({
  ...await importOriginal<typeof import('next/server')>(),
  after: (job: () => Promise<void>) => { jobs.push(job) },
}))

const downloadVideo = vi.hoisted(() => vi.fn())
const extractSceneFrames = vi.hoisted(() => vi.fn())
const generateVideoThumbnail = vi.hoisted(() => vi.fn())
vi.mock('@/lib/media/ytdlp', () => ({ downloadVideo }))
vi.mock('@/lib/media/ffmpeg', () => ({ extractSceneFrames, generateVideoThumbnail }))

const { db } = await import('@/lib/db')
const { ingestedVideos } = await import('@/lib/db/schema')
const { eq } = await import('drizzle-orm')
const { POST } = await import('./route')

const queue = (url = 'https://youtu.be/abc') => POST(new NextRequest('http://localhost/api/ingest', {
  method: 'POST', body: JSON.stringify({ url }), headers: { 'Content-Type': 'application/json' },
}))
const row = (id: string) => db.select().from(ingestedVideos).where(eq(ingestedVideos.id, id)).get()!

describe('ingest pipeline with mocked yt-dlp and ffmpeg', () => {
  it('runs download -> scene frames -> thumbnail and ends ready, rejecting a second job meanwhile', async () => {
    downloadVideo.mockImplementationOnce(async (_url: string, id: string) => ({ mediaPath: `/data/media/${id}.mp4` }))
    extractSceneFrames.mockResolvedValueOnce(['a'])
    generateVideoThumbnail.mockResolvedValueOnce(undefined)
    const { id } = await (await queue()).json()
    expect(row(id).status).toBe('processing')
    expect((await queue('https://youtu.be/other')).status).toBe(429)

    await jobs.shift()!()
    expect(row(id)).toMatchObject({ status: 'ready', mediaPath: `/data/media/${id}.mp4` })
    expect(extractSceneFrames.mock.calls[0][1]).toBe(id)
    expect(generateVideoThumbnail).toHaveBeenCalledOnce()
  })

  it('records the failing stage as error and releases the lock', async () => {
    downloadVideo.mockImplementationOnce(async (_url: string, id: string) => ({ mediaPath: `/data/media/${id}.mp4` }))
    extractSceneFrames.mockRejectedValueOnce(new Error('ffmpeg exploded'))
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const { id } = await (await queue()).json()
    await jobs.shift()!()
    expect(row(id)).toMatchObject({ status: 'error', errorMsg: 'Scene extraction failed. Check the server log for details.' })

    downloadVideo.mockRejectedValueOnce(new Error('yt-dlp 403'))
    const next = await (await queue('https://youtu.be/retry')).json()
    await jobs.shift()!()
    expect(row(next.id).errorMsg).toContain('Video download failed')
  })
})
