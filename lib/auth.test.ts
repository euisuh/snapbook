// @vitest-environment node
import { describe, it, expect, vi, beforeAll, afterEach } from 'vitest'

beforeAll(() => {
  process.env.ADMIN_PASSWORD = 'test-password-123'
  process.env.JWT_SECRET = 'test-secret-for-unit-tests-32chars'
})

describe('auth', () => {
  it('verifyPassword returns true for correct password', async () => {
    const { verifyPassword } = await import('./auth')
    expect(await verifyPassword('test-password-123')).toBe(true)
  })

  it('verifyPassword returns false for wrong password', async () => {
    const { verifyPassword } = await import('./auth')
    expect(await verifyPassword('wrong-password')).toBe(false)
  })

  it('signToken + verifyToken round-trip succeeds', async () => {
    const { signToken, verifyToken } = await import('./auth')
    const token = await signToken()
    expect(typeof token).toBe('string')
    expect(await verifyToken(token)).toBe(true)
  })

  it('verifyToken returns false for garbage', async () => {
    const { verifyToken } = await import('./auth')
    expect(await verifyToken('not-a-token')).toBe(false)
  })
})

describe('session binding', () => {
  afterEach(() => { process.env.ADMIN_PASSWORD = 'test-password-123' })

  it('rejects a token after ADMIN_PASSWORD changes', async () => {
    const { signToken, verifyToken } = await import('./auth')
    const token = await signToken()
    process.env.ADMIN_PASSWORD = 'a-different-password'
    expect(await verifyToken(token)).toBe(false)
  })
})

describe('auth config fails closed', () => {
  const saved = { ...process.env }
  afterEach(() => {
    process.env = { ...saved }
    vi.resetModules()
  })

  it('throws AuthConfigError when JWT_SECRET is missing', async () => {
    delete process.env.JWT_SECRET
    const { signToken, verifyToken, AuthConfigError } = await import('./auth')
    await expect(signToken()).rejects.toBeInstanceOf(AuthConfigError)
    await expect(verifyToken('anything')).rejects.toBeInstanceOf(AuthConfigError)
  })

  it('throws AuthConfigError when JWT_SECRET is shorter than 32 chars', async () => {
    process.env.JWT_SECRET = 'too-short'
    const { getJwtSecret, AuthConfigError } = await import('./auth')
    expect(() => getJwtSecret()).toThrow(AuthConfigError)
  })

  it('accepts a JWT_SECRET of 32+ chars', async () => {
    process.env.JWT_SECRET = 'x'.repeat(32)
    const { getJwtSecret } = await import('./auth')
    expect(getJwtSecret()).toBeInstanceOf(Uint8Array)
  })

  it('throws AuthConfigError when ADMIN_PASSWORD is missing', async () => {
    delete process.env.ADMIN_PASSWORD
    const { verifyPassword, AuthConfigError } = await import('./auth')
    await expect(verifyPassword('anything')).rejects.toBeInstanceOf(AuthConfigError)
  })
})
