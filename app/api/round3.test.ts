// @vitest-environment node
import { describe, it, expect, vi, afterAll } from 'vitest'
import { NextRequest } from 'next/server'
import { rmSync } from 'node:fs'

vi.mock('@/lib/admin-auth', () => ({ requireAdmin: async () => null }))
const root = vi.hoisted(() => {
  process.env.DATABASE_URL = ':memory:'
  process.env.ADMIN_PASSWORD = 'test-password-123'
  process.env.JWT_SECRET = 'test-secret-for-unit-tests-32chars'
  const fs = process.getBuiltinModule('node:fs'), os = process.getBuiltinModule('node:os')
  const dir = fs.mkdtempSync(os.tmpdir() + '/snapbook-r3-')
  process.env.DATA_DIR = dir
  return dir
})
afterAll(() => rmSync(root, { recursive: true, force: true }))

const json = (url: string, method: string, body: unknown) =>
  new NextRequest(url, { method, body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } })
const ctx = (id: string) => ({ params: Promise.resolve({ id }) })

describe('text length limits', () => {
  it('rejects over-limit title, notes and category name with 400', async () => {
    const tips = await import('./tips/route')
    const post = (b: object) => tips.POST(json('http://x/api/tips', 'POST',
      { mediaPath: '/data/media/x.jpg', mediaType: 'screenshot', title: 't', ...b }))
    expect((await post({ title: 'a'.repeat(201) })).status).toBe(400)
    expect((await post({ notes: 'a'.repeat(10_001) })).status).toBe(400)
    const patch = await import('./tips/[id]/route')
    expect((await patch.PATCH(json('http://x', 'PATCH', { title: 'a'.repeat(201) }), ctx('nope'))).status).toBe(400)
    expect((await patch.PATCH(json('http://x', 'PATCH', { notes: 'a'.repeat(10_001) }), ctx('nope'))).status).toBe(400)
    const cats = await import('./categories/route')
    expect((await cats.POST(json('http://x', 'POST', { name: 'a'.repeat(61) }))).status).toBe(400)
  })
})

describe('/api/categories/[id]', () => {
  it('renames, 409s on case-insensitive collision, deletes custom only', async () => {
    const { db } = await import('@/lib/db')
    const { categories, tips, tipCategories } = await import('@/lib/db/schema')
    const route = await import('./categories/[id]/route')
    db.insert(categories).values([{ id: 'c1', name: 'Mine', isPreset: false }, { id: 'c2', name: 'Other mine', isPreset: false }]).run()
    expect((await route.PATCH(json('http://x', 'PATCH', { name: 'Better' }), ctx('c1'))).status).toBe(200)
    expect((await route.PATCH(json('http://x', 'PATCH', { name: 'LIGHTING' }), ctx('c1'))).status).toBe(409)
    expect((await route.PATCH(json('http://x', 'PATCH', { name: ' ' }), ctx('c1'))).status).toBe(400)
    expect((await route.PATCH(json('http://x', 'PATCH', { name: 'z' }), ctx('missing'))).status).toBe(404)

    db.insert(tips).values({ id: 'tc', title: 't', mediaPath: '/data/media/a.jpg', mediaType: 'screenshot', createdAt: 1 } as never).run()
    db.insert(tipCategories).values({ tipId: 'tc', categoryId: 'c2' }).run()
    expect((await route.DELETE(new NextRequest('http://x', { method: 'DELETE' }), ctx('c2'))).status).toBe(200)
    expect(db.select().from(tipCategories).all()).toEqual([])
    expect(db.select().from(tips).all()).toHaveLength(1)
    const preset = db.select().from(categories).all().find((c) => c.isPreset)!
    expect((await route.DELETE(new NextRequest('http://x', { method: 'DELETE' }), ctx(preset.id))).status).toBe(400)
  })
})

describe('admin listing of broken tips', () => {
  it('hides invalid media refs publicly but lists them with all=1', async () => {
    const { db } = await import('@/lib/db')
    const { tips } = await import('@/lib/db/schema')
    db.insert(tips).values({ id: 'broken', title: 'Old layout', mediaPath: '/elsewhere/a.jpg', mediaType: 'screenshot', createdAt: 5 } as never).run()
    const { GET } = await import('./tips/route')
    const ids = async (q: string) => (await (await GET(new NextRequest(`http://x/api/tips${q}`))).json()).map((t: { id: string }) => t.id)
    expect(await ids('')).not.toContain('broken')
    const all = await (await GET(new NextRequest('http://x/api/tips?all=1'))).json()
    expect(all.find((t: { id: string }) => t.id === 'broken').mediaMissing).toBe(true)
  })
})

describe('logout ends the session', () => {
  it('invalidates a copied token', async () => {
    const { signToken, verifyToken } = await import('@/lib/auth')
    const { DELETE } = await import('./auth/route')
    const token = await signToken()
    expect(await verifyToken(token)).toBe(true)
    await DELETE(new NextRequest('http://x/api/auth', { method: 'DELETE', headers: { cookie: `auth=${token}` } }))
    expect(await verifyToken(token)).toBe(false)
    expect(await verifyToken(await signToken())).toBe(true)
  })
})
