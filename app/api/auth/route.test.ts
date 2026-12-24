// @vitest-environment node
import { describe, it, expect, vi, beforeAll } from 'vitest'
import { NextRequest } from 'next/server'

vi.mock('@/lib/auth', () => ({
  AuthConfigError: class AuthConfigError extends Error {},
  verifyPassword: vi.fn().mockImplementation(async (p: string) => p === 'correct-password'),
  signToken: vi.fn().mockResolvedValue('mock.jwt.token'),
}))

beforeAll(() => {
  process.env.TRUST_PROXY = '1'
  process.env.ADMIN_PASSWORD = 'correct-password'
  process.env.JWT_SECRET = 'test-secret-32chars-for-testing!!'
})

describe('POST /api/auth', () => {
  it('returns 200 and sets cookie on correct password', async () => {
    const { POST } = await import('./route')
    const req = new NextRequest('http://localhost/api/auth', {
      method: 'POST',
      body: JSON.stringify({ password: 'correct-password' }),
      headers: { 'Content-Type': 'application/json' },
    })
    const res = await POST(req)
    expect(res.status).toBe(200)
    const cookie = res.headers.get('Set-Cookie')!
    expect(cookie).toContain('auth=')
    expect(cookie).toContain('HttpOnly')
    expect(cookie).toContain('SameSite=Strict')
    expect(cookie).toContain('Max-Age=86400')
  })

  it('returns 401 on wrong password', async () => {
    const { POST } = await import('./route')
    const req = new NextRequest('http://localhost/api/auth', {
      method: 'POST',
      body: JSON.stringify({ password: 'wrong' }),
      headers: { 'Content-Type': 'application/json' },
    })
    const res = await POST(req)
    expect(res.status).toBe(401)
  })
})

describe('POST /api/auth rate limit', () => {
  function login(password: string, ip: string) {
    return new NextRequest('http://localhost/api/auth', {
      method: 'POST',
      body: JSON.stringify({ password }),
      headers: { 'Content-Type': 'application/json', 'x-real-ip': ip },
    })
  }

  it('returns 429 after 5 failed attempts from one IP, even with the right password', async () => {
    const { POST } = await import('./route')
    for (let i = 0; i < 5; i++) {
      expect((await POST(login('wrong', '203.0.113.7'))).status).toBe(401)
    }
    const blocked = await POST(login('correct-password', '203.0.113.7'))
    expect(blocked.status).toBe(429)
    expect(Number(blocked.headers.get('Retry-After'))).toBeGreaterThan(0)
    // other IPs are unaffected
    expect((await POST(login('correct-password', '198.51.100.1'))).status).toBe(200)
  })

  it('caps concurrent attempts from one IP', async () => {
    const { POST } = await import('./route')
    const results = await Promise.all(
      Array.from({ length: 20 }, () => POST(login('wrong', '203.0.113.99')))
    )
    const statuses = results.map((r) => r.status)
    expect(statuses.filter((s) => s === 401)).toHaveLength(5)
    expect(statuses.filter((s) => s === 429)).toHaveLength(15)
  })
})

describe('POST /api/auth misconfigured', () => {
  it('returns 500 with a clear error when auth env is missing', async () => {
    const auth = await import('@/lib/auth')
    vi.mocked(auth.verifyPassword).mockRejectedValueOnce(new auth.AuthConfigError('ADMIN_PASSWORD must be set'))
    const { POST } = await import('./route')
    const res = await POST(
      new NextRequest('http://localhost/api/auth', {
        method: 'POST',
        body: JSON.stringify({ password: 'x' }),
        headers: { 'Content-Type': 'application/json', 'x-real-ip': '192.0.2.50' },
      })
    )
    expect(res.status).toBe(500)
    expect((await res.json()).error).toContain('ADMIN_PASSWORD')
  })
})

describe('DELETE /api/auth', () => {
  it('clears the auth cookie', async () => {
    const { DELETE } = await import('./route')
    const req = new NextRequest('http://localhost/api/auth', { method: 'DELETE' })
    const res = await DELETE(req)
    expect(res.status).toBe(200)
    const cookie = res.headers.get('Set-Cookie')
    expect(cookie).toContain('auth=;')
  })
})

it('bounds streamed JSON without trusting Content-Length and rejects null', async () => {
  const { POST } = await import('./route')
  const login = (body: string | ReadableStream<Uint8Array>, headers: Record<string, string> = {}) => POST(
    new NextRequest('http://localhost/api/auth', {
      method: 'POST', body, duplex: 'half',
      headers: { 'x-real-ip': '192.0.2.12', ...headers },
    }),
  )
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new Uint8Array(3072))
      controller.enqueue(new Uint8Array(3072))
      controller.close()
    },
  })
  expect((await login(stream, { 'content-length': '1' })).status).toBe(413)
  expect((await login('{}', { 'content-length': '4097' })).status).toBe(413)
  expect((await login('null')).status).toBe(400)
})

it('uses separate buckets for relay peers even if they supply the same IP header', async () => {
  const { upstreamHeaders } = await import('../../../docker/relay.mjs')
  const { POST } = await import('./route')
  const login = (password: string, peer: string) => {
    const headers = upstreamHeaders({
      headers: { 'x-real-ip': '203.0.113.15', 'x-forwarded-for': '203.0.113.15', connection: 'x-remove', 'x-remove': 'yes' },
      socket: { remoteAddress: peer },
    })
    expect(headers).toEqual({ 'x-real-ip': peer })
    return POST(new NextRequest('http://localhost/api/auth', {
      method: 'POST', body: JSON.stringify({ password }), headers,
    }))
  }
  for (let i = 0; i < 5; i++) expect((await login('wrong', '192.0.2.15')).status).toBe(401)
  expect((await login('correct-password', '192.0.2.15')).status).toBe(429)
  expect((await login('correct-password', '192.0.2.16')).status).toBe(200)
})

describe('relay with TRUSTED_FORWARDERS', () => {
  it('separates clients behind a trusted proxy and ignores spoofed XFF entries', async () => {
    const { upstreamHeaders, parseForwarders } = await import('../../../docker/relay.mjs')
    const { POST } = await import('./route')
    const forwarders = parseForwarders('172.16.0.0/12, ::1')
    const login = (password: string, peer: string, xff: string) => POST(new NextRequest('http://localhost/api/auth', {
      method: 'POST', body: JSON.stringify({ password }),
      headers: upstreamHeaders({ headers: { 'x-forwarded-for': xff }, socket: { remoteAddress: peer } }, forwarders),
    }))
    // IP A is locked out; the spoofed leftmost entry changes nothing.
    for (let i = 0; i < 5; i++) expect((await login('wrong', '::ffff:172.18.0.1', `9.9.9.${i}, 198.51.100.20`)).status).toBe(401)
    expect((await login('wrong', '172.18.0.1', '198.51.100.20')).status).toBe(429)
    // IP B behind the same proxy is unaffected.
    expect((await login('correct-password', '172.18.0.1', '198.51.100.21')).status).toBe(200)
  })

  it('ignores X-Forwarded-For from peers outside the list and rejects bad config', async () => {
    const { upstreamHeaders, parseForwarders } = await import('../../../docker/relay.mjs')
    const forwarders = parseForwarders('172.16.0.0/12')
    const via = (peer: string, xff: string) => upstreamHeaders(
      { headers: { 'x-forwarded-for': xff }, socket: { remoteAddress: peer } }, forwarders)['x-real-ip']
    expect(via('203.0.113.9', '198.51.100.1')).toBe('203.0.113.9')
    expect(via('172.20.0.2', 'not-an-ip')).toBe('172.20.0.2')
    expect(() => parseForwarders('10.0.0.0/99')).toThrow(/Invalid TRUSTED_FORWARDERS/)
  })

  it('warns once when X-Forwarded-For arrives from an untrusted peer', async () => {
    vi.resetModules()
    const { upstreamHeaders, parseForwarders } = await import('../../../docker/relay.mjs')
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const forwarders = parseForwarders('')
    const hit = () => upstreamHeaders({ headers: { 'x-forwarded-for': '198.51.100.1' }, socket: { remoteAddress: '172.18.0.1' } }, forwarders)
    hit(); hit()
    expect(warn).toHaveBeenCalledTimes(1)
    expect(warn.mock.calls[0][0]).toContain('TRUSTED_FORWARDERS')
    warn.mockRestore()
  })
})
