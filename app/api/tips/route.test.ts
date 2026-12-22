// @vitest-environment node
// app/api/tips/route.test.ts
import { describe, it, expect, vi } from 'vitest'
import { NextRequest } from 'next/server'

vi.mock('@/lib/admin-auth', () => ({ requireAdmin: async () => null }))

vi.hoisted(() => { process.env.DATABASE_URL = ':memory:' })
vi.mock('@paralleldrive/cuid2', () => ({ createId: () => 'new-id-123' }))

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

  it('returns 201 with valid payload', async () => {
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
