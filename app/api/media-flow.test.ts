// @vitest-environment node
import { afterAll, describe, expect, it, vi } from 'vitest'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import sharp from 'sharp'
import { NextRequest } from 'next/server'

vi.mock('@/lib/media/ffmpeg', () => ({
  extractFrameAt: vi.fn().mockResolvedValue(undefined),
}))

const data = await mkdtemp(path.join(tmpdir(), 'snapbook-test-'))
vi.stubEnv('DATA_DIR', data)
vi.stubEnv('MEDIA_DIR', path.join(data, 'custom-media'))
vi.stubEnv('DATABASE_URL', ':memory:')
vi.stubEnv('JWT_SECRET', 'snapbook-integration-test-session-key')
afterAll(() => rm(data, { recursive: true, force: true }))

const { signToken } = await import('@/lib/auth')
const token = await signToken()
const { db } = await import('@/lib/db')
const { categories, ingestedVideos, tipCategories, tips } = await import('@/lib/db/schema')
const { eq } = await import('drizzle-orm')
const { GET: media } = await import('./media/[...path]/route')
const { POST: upload } = await import('./upload/route')
const { POST: capture } = await import('./ingest/[id]/capture/route')
const { GET: ingest } = await import('./ingest/[id]/route')
const { GET: listIngest } = await import('./ingest/route')
const { GET: listTips, POST: save } = await import('./tips/route')
const { PATCH: patch } = await import('./tips/[id]/route')
const { mediaUrl } = await import('@/lib/media-url')

function req(url: string, options: { method?: string; auth?: boolean; json?: unknown; range?: string; form?: FormData } = {}) {
  const headers = new Headers()
  if (options.auth) headers.set('cookie', `auth=${token}`)
  if (options.json) headers.set('content-type', 'application/json')
  if (options.range) headers.set('range', options.range)
  return new NextRequest(new URL(url, 'http://localhost'), {
    method: options.method, headers, body: options.json ? JSON.stringify(options.json) : options.form,
  })
}

function getMedia(url: string, options?: Parameters<typeof req>[1]) {
  return media(req(url, options), { params: Promise.resolve({ path: url.slice('/api/media/'.length).split('/') }) })
}

describe('media publication', () => {
  it('validates uploads, ignores filenames, and serves the published file from a custom directory', async () => {
    const form = new FormData()
    form.set('file', new File(['invalid image'], 'test.jpg', { type: 'image/jpeg' }))
    expect((await upload(req('/api/upload', { method: 'POST', auth: true, form }))).status).toBe(400)

    const jpeg = await sharp({ create: { width: 20, height: 20, channels: 3, background: 'red' } }).jpeg().toBuffer()
    form.set('file', new File([new Uint8Array(jpeg)], 'sample.html', { type: 'image/jpeg' }))
    expect((await upload(req('/api/upload', { method: 'POST', form }))).status).toBe(401)
    const response = await upload(req('/api/upload', { method: 'POST', auth: true, form }))
    expect(response.status).toBe(201)
    const asset = await response.json()
    expect(asset.mediaPath).toMatch(/\.jpg$/)
    expect((await getMedia(asset.mediaUrl)).status).toBe(404)
    const saved = await save(req('/api/tips', { method: 'POST', auth: true, json: { ...asset, title: 'Upload' } }))
    expect(saved.status).toBe(201)
    const served = await getMedia(asset.mediaUrl)
    expect(served.headers.get('x-content-type-options')).toBe('nosniff')
    expect(served.headers.get('content-type')).toBe('image/jpeg')
    expect((await served.arrayBuffer()).byteLength).toBeGreaterThan(0)
  })

  it('keeps ingest private and publishes a captured frame at its nested URL and timestamp', async () => {
    const id = 'video-one'
    const context = { params: Promise.resolve({ id }) }
    db.insert(ingestedVideos).values({ id, sourceUrl: 'https://youtu.be/test', status: 'ready', createdAt: 1, mediaPath: '/data/media/clip.mp4' }).run()
    await mkdir(path.join(data, 'custom-media'), { recursive: true })
    await writeFile(path.join(data, 'custom-media/clip.mp4'), '0123456789')

    expect((await listIngest(req('/api/ingest'))).status).toBe(401)
    expect((await ingest(req('/api/ingest/video-one'), context)).status).toBe(401)
    expect((await capture(req('/api/ingest/video-one/capture', { method: 'POST', auth: true, json: { timeMs: -1 } }), context)).status).toBe(400)
    const result = await capture(req('/api/ingest/video-one/capture', { method: 'POST', auth: true, json: { timeMs: 4200 } }), context)
    expect(result.status).toBe(200)
    const frame = await result.json()
    expect(frame.timeMs).toBe(4200)
    const folder = path.join(data, 'frames', id)
    await mkdir(folder, { recursive: true })
    await writeFile(path.join(folder, `manual_${frame.frameId}.jpg`), 'frame')
    expect((await getMedia(frame.url)).status).toBe(404)

    const review = await (await ingest(req('/api/ingest/video-one', { auth: true }), context)).json()
    expect(review.mediaPath).toBeUndefined()
    expect(review.frames).toEqual([{ mediaPath: frame.mediaPath, url: frame.url, timeMs: 4200 }])
    const saved = await save(req('/api/tips', { method: 'POST', auth: true, json: {
      title: 'Frame tip', mediaType: 'video_frame', videoId: id, mediaPath: frame.mediaPath, frameTimeMs: frame.timeMs,
    } }))
    expect(saved.status).toBe(201)
    const { id: tipId } = await saved.json()
    const gallery = await (await listTips(req('/api/tips'))).json()
    const tip = gallery.find((candidate: { id: string }) => candidate.id === tipId)
    expect(tip.frameTimeMs).toBe(4200)
    expect(mediaUrl(tip.mediaPath)).toBe(frame.url)
    expect(await (await getMedia(mediaUrl(tip.mediaPath))).text()).toBe('frame')

    const suffix = await getMedia(review.videoUrl, { auth: true, range: 'bytes=-3' })
    expect(suffix.status).toBe(206)
    expect(suffix.headers.get('content-range')).toBe('bytes 7-9/10')
    expect(await suffix.text()).toBe('789')
    const clamped = await getMedia(review.videoUrl, { auth: true, range: 'bytes=8-50' })
    expect(await clamped.text()).toBe('89')
    const invalid = await getMedia(review.videoUrl, { auth: true, range: 'bytes=9-1' })
    expect(invalid.status).toBe(416)
    expect(invalid.headers.get('content-range')).toBe('bytes */10')
    await mkdir(path.join(data, 'custom-media/directory.mp4'))
    expect((await getMedia('/api/media/media/directory.mp4', { auth: true })).status).toBe(404)
  })
})

it('rolls back tip creation and category edits with unknown category IDs', async () => {
  const [category] = db.select().from(categories).limit(1).all()
  const payload = { title: 'Original', mediaType: 'screenshot', mediaPath: '/data/media/example.jpg' }
  const post = (categoryIds: string[]) =>
    save(req('/api/tips', { method: 'POST', auth: true, json: { ...payload, categoryIds } }))
  expect((await post(['unknown'])).status).toBe(400)
  expect(db.select().from(tips).where(eq(tips.title, 'Original')).get()).toBeUndefined()
  const { id } = await (await post([category.id])).json()
  const response = await patch(req(`/api/tips/${id}`, {
    method: 'PATCH', auth: true, json: { title: 'Changed', categoryIds: ['unknown'] },
  }), { params: Promise.resolve({ id }) })
  expect(response.status).toBe(400)
  expect(db.select().from(tips).where(eq(tips.id, id)).get()?.title).toBe('Original')
  expect(db.select().from(tipCategories).where(eq(tipCategories.tipId, id)).all()).toEqual([{ tipId: id, categoryId: category.id }])
  const filtered = await (await listTips(req(`/api/tips?category=${category.id}`))).json()
  expect(filtered).toHaveLength(1)
  db.update(tips).set({ status: 'pending' }).where(eq(tips.id, id)).run()
  expect(await (await listTips(req(`/api/tips?category=${category.id}`))).json()).toEqual([])
})
