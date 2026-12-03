import { NextRequest, NextResponse } from 'next/server'
import { AuthConfigError, verifyPassword, signToken } from '@/lib/auth'

const COOKIE_OPTIONS = [
  'Path=/',
  'HttpOnly',
  'SameSite=Strict',
  'Max-Age=86400',
  ...(process.env.NODE_ENV === 'production' ? ['Secure'] : []),
].join('; ')

// Login rate limit: MAX_FAILURES failed attempts per IP per WINDOW_MS.
// ponytail: in-memory, per process. Resets on restart and is not shared across replicas;
// move to Redis/SQLite if this ever runs as more than one instance.
const MAX_FAILURES = 5
const WINDOW_MS = 15 * 60 * 1000
const failures = new Map<string, { count: number; resetAt: number }>()

function clientIp(request: NextRequest): string {
  // Trusts the first X-Forwarded-For hop; only meaningful behind a reverse proxy that sets it.
  return (
    request.headers.get('x-forwarded-for')?.split(',')[0].trim() ||
    request.headers.get('x-real-ip') ||
    'unknown'
  )
}

function activeEntry(ip: string, now: number) {
  const entry = failures.get(ip)
  if (entry && entry.resetAt <= now) {
    failures.delete(ip)
    return undefined
  }
  return entry
}

function recordFailure(ip: string, now: number) {
  if (failures.size > 10_000) {
    for (const [key, e] of failures) if (e.resetAt <= now) failures.delete(key)
  }
  const entry = activeEntry(ip, now)
  if (entry) entry.count++
  else failures.set(ip, { count: 1, resetAt: now + WINDOW_MS })
}

export async function POST(request: NextRequest) {
  const ip = clientIp(request)
  const now = Date.now()
  const entry = activeEntry(ip, now)
  if (entry && entry.count >= MAX_FAILURES) {
    return NextResponse.json(
      { error: 'Too many failed login attempts. Try again later.' },
      { status: 429, headers: { 'Retry-After': String(Math.ceil((entry.resetAt - now) / 1000)) } }
    )
  }

  const body = await request.json().catch(() => ({}))
  const { password } = body as { password?: string }

  try {
    if (!password || typeof password !== 'string' || !(await verifyPassword(password))) {
      recordFailure(ip, now)
      return NextResponse.json({ error: 'Invalid password' }, { status: 401 })
    }

    const token = await signToken()
    failures.delete(ip)
    const response = NextResponse.json({ ok: true })
    response.headers.set('Set-Cookie', `auth=${token}; ${COOKIE_OPTIONS}`)
    return response
  } catch (err) {
    if (err instanceof AuthConfigError) {
      console.error(`Auth misconfigured: ${err.message}`)
      return NextResponse.json({ error: `Server auth is not configured: ${err.message}` }, { status: 500 })
    }
    throw err
  }
}

export async function DELETE(_request: NextRequest) {
  const response = NextResponse.json({ ok: true })
  response.headers.set('Set-Cookie', `auth=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0`)
  return response
}
