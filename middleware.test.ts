// @vitest-environment node
import { describe, it, expect, afterEach, vi } from 'vitest'
import { NextRequest } from 'next/server'

const SECRET = 'middleware-test-secret-32-chars-long!!'

function req(path: string, method = 'GET', token?: string) {
  return new NextRequest(`http://localhost${path}`, {
    method,
    headers: token ? { cookie: `auth=${token}` } : {},
  })
}

describe('middleware', () => {
  const saved = { ...process.env }
  afterEach(() => {
    process.env = { ...saved }
    vi.resetModules()
  })

  it('returns 500 instead of falling back when JWT_SECRET is missing', async () => {
    delete process.env.JWT_SECRET
    const { proxy: middleware } = await import('./proxy')
    const res = await middleware(req('/api/tips', 'POST', 'some.jwt.token'))
    expect(res.status).toBe(500)
    expect((await res.json()).error).toContain('JWT_SECRET')
  })

  it('rejects a token signed with the old hardcoded fallback secret', async () => {
    process.env.JWT_SECRET = SECRET
    const { SignJWT } = await import('jose')
    const forged = await new SignJWT({ role: 'admin' })
      .setProtectedHeader({ alg: 'HS256' })
      .sign(new TextEncoder().encode('dev-secret-change-me-in-production'))
    const { proxy: middleware } = await import('./proxy')
    const res = await middleware(req('/api/tips', 'POST', forged))
    expect(res.status).toBe(401)
  })

  it('requires auth to create a category', async () => {
    process.env.JWT_SECRET = SECRET
    const { proxy: middleware } = await import('./proxy')
    expect((await middleware(req('/api/categories', 'POST'))).status).toBe(401)
    expect((await middleware(req('/api/categories', 'GET'))).headers.get('x-middleware-next')).toBe('1')
  })

  it('requires auth for uploads', async () => {
    process.env.JWT_SECRET = SECRET
    const { proxy: middleware } = await import('./proxy')
    expect((await middleware(req('/api/upload', 'POST'))).status).toBe(401)
    expect((await middleware(req('/api/upload', 'DELETE'))).status).toBe(401)
  })

  it('lets a valid token through when JWT_SECRET is set', async () => {
    process.env.JWT_SECRET = SECRET
    const { signToken } = await import('@/lib/auth')
    const { proxy: middleware } = await import('./proxy')
    const res = await middleware(req('/api/tips', 'POST', await signToken()))
    expect(res.status).toBe(200)
    expect(res.headers.get('x-middleware-next')).toBe('1')
  })
})

it('preserves the source and timestamp through the login redirect without a cookie', async () => {
  const { proxy } = await import('./proxy')
  const clip = '/admin?clip=https%3A%2F%2Fyoutu.be%2Fcamera&timeMs=4200'
  const response = await proxy(req(clip))
  expect(response.status).toBe(307)
  const redirect = new URL(response.headers.get('location')!)
  expect(redirect.pathname).toBe('/admin/login')
  expect(redirect.searchParams.get('next')).toBe(clip)
})

describe('DEMO_MODE', () => {
  const saved = { ...process.env }
  afterEach(() => { process.env = { ...saved }; vi.resetModules() })

  it('blocks writes and ingest with 403 but allows reads', async () => {
    process.env.JWT_SECRET = SECRET
    process.env.DEMO_MODE = '1'
    const { proxy } = await import('./proxy')
    expect((await proxy(req('/api/upload', 'POST'))).status).toBe(403)
    expect((await proxy(req('/api/tips', 'POST'))).status).toBe(403)
    expect((await proxy(req('/api/ingest', 'POST'))).status).toBe(403)
    expect((await proxy(req('/api/tips', 'GET'))).status).toBe(200)
  })
})
