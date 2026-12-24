// @vitest-environment node
// app/api/tips/route.test.ts
import { describe, it, expect, vi, afterAll } from 'vitest'
import { NextRequest } from 'next/server'
import { mkdirSync, writeFileSync, rmSync } from 'node:fs'
import path from 'node:path'

vi.mock('@/lib/admin-auth', () => ({ requireAdmin: async () => null }))

const root = vi.hoisted(() => {
  process.env.DATABASE_URL = ':memory:'
  const fs = process.getBuiltinModule('node:fs'), os = process.getBuiltinModule('node:os')
  const dir = fs.mkdtempSync(os.tmpdir() + '/snapbook-tips-')
  process.env.DATA_DIR = dir
  return dir
})
vi.mock('@paralleldrive/cuid2', () => ({ createId: () => 'new-id-123' }))

afterAll(() => rmSync(root, { recursive: true, force: true }))

describe('GET /api/tips', () => {
  it('returns tip list', async () => {
    const { GET } = await import('./route')
    const req = new NextRequest('http://localhost/api/tips')
    const res = await GET(req)
    expect(res.status).toBe(200)
    const data = await res.json()
    expect(Array.isArray(data)).toBe(true)
  })
})

describe('GET /api/tips search', () => {
  it('matches multi-word queries when every term appears in any order', async () => {
    mkdirSync(path.join(root, 'media'), { recursive: true })
    writeFileSync(path.join(root, 'media/s.jpg'), 'x')
    const { db } = await import('@/lib/db')
    const { tips } = await import('@/lib/db/schema')
    db.insert(tips).values({ id: 'search-1', title: 'Rule of thirds', mediaPath: '/data/media/s.jpg',
      mediaType: 'screenshot', status: 'ready', createdAt: Date.now() } as never).run()
    const { listTips } = await import('@/lib/tips')
    expect(listTips({ query: 'rule thirds' }).map((t) => t.id)).toContain('search-1')
    expect(listTips({ query: 'thirds  RULE' }).map((t) => t.id)).toContain('search-1')
    expect(listTips({ query: 'rule horizon' }).map((t) => t.id)).not.toContain('search-1')
  })

  it('does not throw on a huge query', async () => {
    const { listTips } = await import('@/lib/tips')
    expect(() => listTips({ query: 'a '.repeat(2000) })).not.toThrow()
  })
})

describe('POST /api/tips', () => {
  it('returns 400 when title missing', async () => {
    const { POST } = await import('./route')
    const req = new NextRequest('http://localhost/api/tips', {
      method: 'POST',
      body: JSON.stringify({ mediaPath: '/data/media/x.jpg', mediaType: 'screenshot' }),
      headers: { 'Content-Type': 'application/json' },
    })
    const res = await POST(req)
    expect(res.status).toBe(400)
  })

  it('returns 400 for a missing file or another video\'s frame', async () => {
    const { POST } = await import('./route')
    const post = (json: object) => POST(new NextRequest('http://localhost/api/tips', {
      method: 'POST', body: JSON.stringify(json), headers: { 'Content-Type': 'application/json' },
    }))
    expect((await post({ title: 'A', mediaPath: '/data/media/nope.jpg', mediaType: 'screenshot' })).status).toBe(400)
    mkdirSync(path.join(root, 'frames/vid-a'), { recursive: true })
    writeFileSync(path.join(root, 'frames/vid-a/1.jpg'), 'x')
    const frame = { title: 'A', mediaPath: '/data/frames/vid-a/1.jpg', mediaType: 'video_frame' }
    expect((await post(frame)).status).toBe(400)
    expect((await post({ ...frame, videoId: 'vid-b' })).status).toBe(400)
  })

  it('returns 201 with valid payload', async () => {
    mkdirSync(path.join(root, 'media'), { recursive: true })
    writeFileSync(path.join(root, 'media/x.jpg'), 'x')
    const { POST } = await import('./route')
    const req = new NextRequest('http://localhost/api/tips', {
      method: 'POST',
      body: JSON.stringify({ title: 'A tip', mediaPath: '/data/media/x.jpg', mediaType: 'screenshot', categoryIds: [] }),
      headers: { 'Content-Type': 'application/json' },
    })
    const res = await POST(req)
    expect(res.status).toBe(201)
    const data = await res.json()
    expect(data.id).toBe('new-id-123')
  })
})
