// @vitest-environment node
import { afterAll, describe, expect, it, vi } from 'vitest'
import { mkdtemp, mkdir, writeFile, rm, stat } from 'node:fs/promises'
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
const { GET: media, HEAD: head } = await import('./media/[...path]/route')
const { POST: upload, DELETE: deleteUpload } = await import('./upload/route')
const { POST: capture } = await import('./ingest/[id]/capture/route')
const { GET: ingest, DELETE: deleteIngest } = await import('./ingest/[id]/route')
const { GET: listIngest } = await import('./ingest/route')
const { GET: listTips, POST: save } = await import('./tips/route')
const { PATCH: patch, DELETE: deleteTip } = await import('./tips/[id]/route')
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

  it('refuses to delete an upload id that belongs to an ingest', async () => {
    const id = 'processingingest1'
    db.insert(ingestedVideos).values({ id, sourceUrl: 'https://youtu.be/x', status: 'processing', createdAt: 1 }).run()
    await mkdir(path.join(data, 'custom-media'), { recursive: true })
    const partial = path.join(data, 'custom-media', `${id}.mp4.part`)
    await writeFile(partial, 'partial')
    const response = await deleteUpload(req('/api/upload', { method: 'DELETE', auth: true, json: { id } }))
    expect(response.status).toBe(409)
    expect((await stat(partial)).isFile()).toBe(true)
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
    const multi = await getMedia(review.videoUrl, { auth: true, range: 'bytes=0-1,5-6' })
    expect(multi.status).toBe(200)
    expect((await multi.arrayBuffer()).byteLength).toBe(10)
    await mkdir(path.join(data, 'custom-media/directory.mp4'))
    expect((await getMedia('/api/media/media/directory.mp4', { auth: true })).status).toBe(404)
  })
})

it('rolls back tip creation and category edits with unknown category IDs', async () => {
  await mkdir(path.join(data, 'custom-media'), { recursive: true })
  await writeFile(path.join(data, 'custom-media/example.jpg'), 'fixture')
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


it('acknowledges media HEAD requests without streaming bytes', async () => {
  const file = '/api/media/media/head-test.mp4'
  await mkdir(path.join(data, 'custom-media'), { recursive: true })
  await writeFile(path.join(data, 'custom-media/head-test.mp4'), 'test data')
  const response = await head(req(file, { method: 'HEAD', auth: true, range: 'bytes=0-2' }), {
    params: Promise.resolve({ path: ['media', 'head-test.mp4'] }),
  })
  expect(response.status).toBe(206)
  expect(response.headers.get('content-length')).toBe('3')
  expect(response.body).toBeNull()
  const denied = await head(req(file, { method: 'HEAD' }), { params: Promise.resolve({ path: ['media', 'head-test.mp4'] }) })
  expect(denied.status).toBe(404)
  expect(denied.body).toBeNull()
})

it('rejects oversized upload bodies before parsing and accepts bodies above the old Proxy limit', async () => {
  const response = await upload(new NextRequest('http://localhost/api/upload', {
    method: 'POST', headers: { cookie: `auth=${token}`, 'content-length': String(101 * 1024 * 1024) },
  }))
  expect(response.status).toBe(413)
  const jpeg = await sharp({ create: { width: 20, height: 20, channels: 3, background: 'red' } }).jpeg().toBuffer()
  const form = new FormData()
  form.set('file', new File([new Uint8Array(jpeg)], 'sample.jpg', { type: 'image/jpeg' }))
  form.set('padding', 'x'.repeat(11 * 1024 * 1024))
  expect((await upload(req('/api/upload', { method: 'POST', auth: true, form }))).status).toBe(201)
})

it('keeps shared assets and then reclaims ingest files after the last tip is deleted', async () => {
  const id = 'cleanup-video'
  const context = { params: Promise.resolve({ id }) }
  const url = '/api/ingest/' + id
  const remove = () => deleteIngest(req(url, { method: 'DELETE', auth: true }), context)
  const partial = path.join(data, 'custom-media', id + '.mp4.part')
  const frames = path.join(data, 'frames', id)
  const frame = path.join(frames, '0001.jpg')
  const thumb = path.join(data, 'thumbs', id + '.jpg')
  db.insert(ingestedVideos).values({ id, sourceUrl: 'https://youtu.be/test', status: 'processing', createdAt: 1 }).run()
  await mkdir(frames, { recursive: true })
  await mkdir(path.dirname(thumb), { recursive: true })
  for (const file of [partial, frame, thumb]) await writeFile(file, 'fixture')
  expect((await remove()).status).toBe(409)
  db.update(ingestedVideos).set({ status: 'ready' }).where(eq(ingestedVideos.id, id)).run()

  for (const tipId of ['cleanup-first', 'cleanup-last']) {
    db.insert(tips).values({ id: tipId, title: tipId, mediaType: 'video_frame',
      mediaPath: tipId === 'cleanup-first' ? frame : `/data/frames/${id}/0001.jpg`, createdAt: 1,
    }).run()
  }
  const removeTip = (id: string) => deleteTip(req('/api/tips/' + id, { method: 'DELETE', auth: true }), {
    params: Promise.resolve({ id }),
  })
  expect((await remove()).status).toBe(409)
  expect((await removeTip('cleanup-first')).status).toBe(200)
  expect((await stat(frame)).isFile()).toBe(true)
  expect((await removeTip('cleanup-last')).status).toBe(200)
  // Frame stays while its ingest exists so it can be picked again on the review page.
  expect((await stat(frame)).isFile()).toBe(true)
  globalThis.snapbookCaptureId = id
  expect((await remove()).status).toBe(409)
  globalThis.snapbookCaptureId = undefined
  expect((await remove()).status).toBe(200)
  for (const file of [partial, frames, thumb]) await expect(stat(file)).rejects.toMatchObject({ code: 'ENOENT' })
})

it('publishes category RSS with escaped text and excludes unpublished tips', async () => {
  const { GET: feed } = await import('../feed.xml/route')
  const [category] = db.select().from(categories).limit(1).all()
  db.insert(tips).values({ id: 'feed-tip', title: 'Light & shadow', notes: '<b>Plain text</b>',
    mediaType: 'screenshot', mediaPath: '/data/media/feed.jpg', createdAt: 1,
  }).run()
  db.insert(tipCategories).values({ tipId: 'feed-tip', categoryId: category.id }).run()
  const response = feed(req('/feed.xml?category=' + category.id))
  expect(response.headers.get('content-type')).toContain('application/rss+xml')
  const xml = await response.text()
  expect(xml).toContain('<title>Light &amp; shadow</title>')
  expect(xml).toContain('&amp;lt;b&amp;gt;Plain text')
  expect(xml).not.toContain('Frame tip')
  db.update(tips).set({ status: 'pending' }).where(eq(tips.id, 'feed-tip')).run()
  expect(await feed(req('/feed.xml')).text()).not.toContain('Light &amp; shadow')
})

it('rotates EXIF orientation into stored pixels and removes metadata', async () => {
  const jpeg = await sharp({ create: { width: 40, height: 20, channels: 3, background: 'red' } })
    .jpeg().withMetadata({ orientation: 6 }).toBuffer()
  const form = new FormData()
  form.set('file', new File([new Uint8Array(jpeg)], 'portrait.jpg', { type: 'image/jpeg' }))
  const result = await upload(req('/api/upload', { method: 'POST', auth: true, form }))
  expect(result.status).toBe(201)
  const { mediaUrl } = await result.json()
  const stored = await getMedia(mediaUrl, { auth: true })
  const metadata = await sharp(Buffer.from(await stored.arrayBuffer())).metadata()
  expect(metadata).toMatchObject({ width: 20, height: 40 })
  expect(metadata.exif).toBeUndefined()
})

it('bounds API and RSS results before joining categories and filters across the library', async () => {
  const selected = db.select().from(categories).limit(2).all()
  const origin = 'https://photos.example'
  const { GET: feed } = await import('../feed.xml/route')
  vi.stubEnv('SITE_URL', origin)
  try {
    for (let i = 0; i < 54; i++) {
      const id = 'page-' + String(i).padStart(2, '0')
      db.insert(tips).values({ id, title: 'Éclairage 100%', mediaType: 'screenshot',
        mediaPath: '/data/media/page.jpg', createdAt: 20, status: i === 53 ? 'pending' : 'ready',
      }).run()
      db.insert(tipCategories).values(selected.map((category) => ({ tipId: id, categoryId: category.id }))).run()
    }
    const path = '/api/tips?category=' + selected[0].id + '&q=' + encodeURIComponent('éclairage 100%')
    const first = await listTips(req(path))
    const firstPage = await first.json()
    expect(firstPage).toHaveLength(24)
    expect(firstPage[23]).toMatchObject({ id: 'page-23', categories: expect.any(Array) })
    expect(firstPage[23].categories).toHaveLength(2)
    expect(first.headers.get('link')).toContain('page=2>; rel="next"')
    expect((await (await listTips(req(path + '&page=2'))).json())[0].id).toBe('page-24')
    const third = await listTips(req(path + '&page=3'))
    expect(await third.json()).toHaveLength(5)
    expect(third.headers.has('link')).toBe(false)
    const xml = await feed(req('/feed.xml?category=' + selected[0].id)).text()
    expect(xml.match(/<item>/g)).toHaveLength(50)
    expect(xml).toContain('<guid>https://photos.example/tips/page-00</guid>')
    expect(xml).not.toContain('/tips/page-50')
    vi.stubEnv('SITE_URL', 'https://new.example')
    expect(await feed(req('/feed.xml')).text()).toContain('https://new.example/tips/page-00')
  } finally {
    vi.stubEnv('SITE_URL', undefined)
  }
})

it('cleans source URLs during publication and on reads of legacy tips', async () => {
  await mkdir(path.join(data, 'custom-media'), { recursive: true })
  await writeFile(path.join(data, 'custom-media/sample.jpg'), 'fixture')
  const sourceUrl = 'https://www.youtube.com/watch?v=public&list=private&si=tracked#fragment'
  const response = await save(req('/api/tips', { method: 'POST', auth: true, json: {
    title: 'Privacy sample', mediaType: 'screenshot', mediaPath: '/data/media/sample.jpg', frameTimeMs: 6200, sourceUrl,
  } }))
  expect(response.status).toBe(201)
  const { id } = await response.json()
  const { GET } = await import('./tips/[id]/route')
  const clean = 'https://www.youtube.com/watch?v=public&t=6'
  expect(db.select().from(tips).where(eq(tips.id, id)).get()?.sourceUrl).toBe(clean)
  db.update(tips).set({ sourceUrl }).where(eq(tips.id, id)).run()
  const legacy = await GET(req('/api/tips/' + id), { params: Promise.resolve({ id }) })
  expect((await legacy.json()).sourceUrl).toBe(clean)
})

it('keeps published media when the database refuses to delete the tip', async () => {
  const id = 'delete-failure'
  const mediaPath = '/data/media/delete-failure.jpg'
  const file = path.join(data, 'custom-media', 'delete-failure.jpg')
  await writeFile(file, 'fixture')
  db.insert(tips).values({ id, title: 'Retain on failure', mediaType: 'screenshot', mediaPath, createdAt: 1 }).run()
  const failure = vi.spyOn(db, 'delete').mockImplementationOnce(() => { throw new Error('SQLITE_BUSY') })
  try {
    await expect(deleteTip(req('/api/tips/' + id, { method: 'DELETE', auth: true }), {
      params: Promise.resolve({ id }),
    })).rejects.toThrow('SQLITE_BUSY')
    expect(await (await getMedia('/api/media/media/delete-failure.jpg')).text()).toBe('fixture')
  } finally {
    failure.mockRestore()
  }
})

async function uploadJpeg() {
  const jpeg = await sharp({ create: { width: 900, height: 600, channels: 3, background: 'blue' } }).jpeg().toBuffer()
  const form = new FormData()
  form.set('file', new File([new Uint8Array(jpeg)], 'a.jpg', { type: 'image/jpeg' }))
  const response = await upload(req('/api/upload', { method: 'POST', auth: true, form }))
  expect(response.status).toBe(201)
  return response.json() as Promise<{ id: string; mediaPath: string; thumbPath: string; mediaUrl: string; thumbUrl: string }>
}

it('caches published media forever with validators and keeps unpublished files uncached', async () => {
  const asset = await uploadJpeg()
  const privateResponse = await getMedia(asset.mediaUrl, { auth: true })
  expect(privateResponse.headers.get('cache-control')).toBe('private, no-store')
  await save(req('/api/tips', { method: 'POST', auth: true, json: { ...asset, title: 'Cached' } }))
  const first = await getMedia(asset.thumbUrl)
  expect(first.headers.get('cache-control')).toBe('public, max-age=31536000, immutable')
  const etag = first.headers.get('etag')!
  expect(etag).toBeTruthy()
  expect(first.headers.get('last-modified')).toBeTruthy()
  const again = media(new NextRequest(new URL(asset.thumbUrl, 'http://localhost'), { headers: { 'if-none-match': etag } }),
    { params: Promise.resolve({ path: asset.thumbUrl.slice('/api/media/'.length).split('/') }) })
  expect((await again).status).toBe(304)
})

it('generates a thumbnail for captured-frame tips', async () => {
  const id = 'frame-thumb-video'
  db.insert(ingestedVideos).values({ id, sourceUrl: 'https://youtu.be/t', status: 'ready', createdAt: 1 }).run()
  await mkdir(path.join(data, 'frames', id), { recursive: true })
  await sharp({ create: { width: 1280, height: 720, channels: 3, background: 'green' } }).jpeg().toFile(path.join(data, 'frames', id, 'f.jpg'))
  const saved = await save(req('/api/tips', { method: 'POST', auth: true, json: {
    title: 'Frame', mediaType: 'video_frame', videoId: id, mediaPath: `/data/frames/${id}/f.jpg`, frameTimeMs: 1,
  } }))
  expect(saved.status).toBe(201)
  const { id: tipId } = await saved.json()
  const row = db.select().from(tips).where(eq(tips.id, tipId)).get()!
  expect(row.thumbPath).toBe(`/data/thumbs/${tipId}.jpg`)
  expect((await sharp(path.join(data, 'thumbs', `${tipId}.jpg`)).metadata()).width).toBe(640)
})

it('reclaims an upload whose tip failed, via the cleanup call and via the sweep', async () => {
  const { sweepOrphans } = await import('@/lib/media/cleanup')
  const exists = (ref: string) => stat(path.join(ref.includes('/thumbs/') ? path.join(data, 'thumbs') : path.join(data, 'custom-media'),
    path.basename(ref))).then(() => true, () => false)
  const failed = await uploadJpeg()
  const bad = await save(req('/api/tips', { method: 'POST', auth: true, json: { ...failed, title: 'Bad', categoryIds: ['unknown'] } }))
  expect(bad.status).toBe(400)
  const kept = await uploadJpeg()
  expect((await save(req('/api/tips', { method: 'POST', auth: true, json: { ...kept, title: 'Kept' } }))).status).toBe(201)
  expect(await exists(failed.mediaPath)).toBe(true)

  expect(sweepOrphans(60 * 60 * 1000)).toEqual([]) // too new
  const removed = sweepOrphans(60 * 60 * 1000, Date.now() + 2 * 60 * 60 * 1000)
  expect(removed).toEqual(expect.arrayContaining([failed.mediaPath, failed.thumbPath]))
  expect(removed).not.toContain(kept.mediaPath)
  expect(await exists(failed.mediaPath)).toBe(false)
  expect(await exists(kept.mediaPath)).toBe(true)

  const second = await uploadJpeg()
  const { DELETE: discard } = await import('./upload/route')
  const body = (id: string) => req('/api/upload', { method: 'DELETE', auth: true, json: { id } })
  expect((await discard(req('/api/upload', { method: 'DELETE', json: { id: second.id } }))).status).toBe(401)
  expect((await discard(body(second.id))).status).toBe(200)
  expect(await exists(second.mediaPath)).toBe(false)
  expect(await exists(second.thumbPath)).toBe(false)
  expect((await discard(body(kept.id))).status).toBe(200)
  expect(await exists(kept.mediaPath)).toBe(true) // referenced by a tip
})

it('keeps ingest files when the database refuses to delete the ingest', async () => {
  const id = 'ingest-delete-failure'
  const file = path.join(data, 'custom-media', id + '.mp4')
  await writeFile(file, 'video')
  db.insert(ingestedVideos).values({ id, sourceUrl: 'https://youtu.be/x', status: 'ready', createdAt: 1, mediaPath: `/data/media/${id}.mp4` }).run()
  const failure = vi.spyOn(db, 'delete').mockImplementationOnce(() => { throw new Error('SQLITE_BUSY') })
  try {
    await expect(deleteIngest(req('/api/ingest/' + id, { method: 'DELETE', auth: true }), {
      params: Promise.resolve({ id }),
    })).rejects.toThrow('SQLITE_BUSY')
    expect(await stat(file)).toBeTruthy()
  } finally {
    failure.mockRestore()
  }
})

it('treats category names case-insensitively', async () => {
  const { POST: addCategory } = await import('./categories/route')
  const add = (name: string) => addCategory(req('/api/categories', { method: 'POST', auth: true, json: { name } }))
  expect((await add('Golden Hour')).status).toBe(201)
  expect((await add('golden hour')).status).toBe(409)
  expect((await add('LIGHTING')).status).toBe(409) // preset
})
