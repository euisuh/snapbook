import { isIP } from 'node:net'
import { NextRequest, NextResponse } from 'next/server'
import { AuthConfigError, bumpSessionEpoch, verifyPassword, signToken, verifyToken } from '@/lib/auth'

const COOKIE_OPTIONS = [
  'Path=/',
  'HttpOnly',
  'SameSite=Strict',
  'Max-Age=86400',
  ...(process.env.NODE_ENV === 'production' ? ['Secure'] : []),
].join('; ')

// Login rate limit: MAX_ATTEMPTS attempts per IP per WINDOW_MS; a successful login clears the count.
// Attempts are reserved before the async password check so concurrent requests cannot overshoot.
// ponytail: in-memory, per process. Resets on restart and is not shared across replicas;
// move to Redis/SQLite if this ever runs as more than one instance.
const MAX_ATTEMPTS = 5
const WINDOW_MS = 15 * 60 * 1000
const MAX_TRACKED_IPS = 10_000
const MAX_LOGIN_BYTES = 4 * 1024
// Map keeps insertion order, and every entry gets the same window length, so the first
// entry always has the earliest resetAt. That makes pruning and eviction O(1) amortized.
const attempts = new Map<string, { count: number; resetAt: number }>()

function clientIp(request: NextRequest): string {
  // Enable only on a private listener behind a proxy that overwrites X-Real-IP.
  if (process.env.TRUST_PROXY !== '1') return 'direct'
  const ip = request.headers.get('x-real-ip') ?? ''
  return isIP(ip) ? ip : 'direct'
}

// Returns 0 if the attempt is allowed (and records it), else seconds until the window resets.
function takeAttempt(ip: string, now: number): number {
  for (const [key, e] of attempts) {
    if (e.resetAt > now) break
    attempts.delete(key)
  }
  const entry = attempts.get(ip)
  // The prune above stops at the first live entry, so an expired entry can survive it if the
  // clock stepped backwards. Without this check such an entry returns a negative retry time,
  // which POST treats as allowed without counting, i.e. unlimited attempts.
  if (entry && entry.resetAt <= now) attempts.delete(ip)
  else if (entry) {
    if (entry.count >= MAX_ATTEMPTS) return Math.ceil((entry.resetAt - now) / 1000)
    entry.count++
    return 0
  }
  // ponytail: at capacity, evict the oldest IP. Only reachable with >10k distinct IPs in one
  // window, i.e. spoofed headers, which already bypass the limit (see README).
  if (attempts.size >= MAX_TRACKED_IPS) attempts.delete(attempts.keys().next().value!)
  attempts.set(ip, { count: 1, resetAt: now + WINDOW_MS })
  return 0
}

let warned = false
export async function POST(request: NextRequest) {
  const ip = clientIp(request)
  if (!warned && ip === 'direct' && process.env.NODE_ENV === 'production') {
    warned = true
    console.warn('Login rate limit: all clients share one bucket (TRUST_PROXY unset or no X-Real-IP). 5 bad attempts lock everyone out for 15 min.')
  }
  const retryAfter = takeAttempt(ip, Date.now())
  if (retryAfter > 0) {
    return NextResponse.json(
      { error: 'Too many failed login attempts. Try again later.' },
      { status: 429, headers: { 'Retry-After': String(retryAfter) } }
    )
  }

  const tooLarge = () => NextResponse.json({ error: 'Login body exceeds 4 KiB' }, { status: 413 })
  if (Number(request.headers.get('content-length')) > MAX_LOGIN_BYTES) return tooLarge()
  let bytes = 0
  const stream = request.body?.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      bytes += chunk.byteLength
      if (bytes > MAX_LOGIN_BYTES) controller.error(new Error('Login body exceeds limit'))
      else controller.enqueue(chunk)
    },
  }))
  const body = await new Response(stream).json().catch(() => null)
  if (bytes > MAX_LOGIN_BYTES) return tooLarge()
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return NextResponse.json({ error: 'Invalid login body' }, { status: 400 })
  }
  const { password } = body as { password?: string }

  try {
    if (!password || typeof password !== 'string' || !(await verifyPassword(password))) {
      return NextResponse.json({ error: 'Invalid password' }, { status: 401 })
    }

    const token = await signToken()
    attempts.delete(ip)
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

// Logout bumps the session epoch, so a copied token dies too (single admin: logout = sign out everywhere).
export async function DELETE(request: NextRequest) {
  const token = request.cookies.get('auth')?.value
  if (token && await verifyToken(token).catch(() => false)) bumpSessionEpoch()
  const secure = request.nextUrl.protocol === 'https:' || process.env.NODE_ENV === 'production'
  const response = NextResponse.json({ ok: true })
  response.headers.set('Set-Cookie', `auth=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secure ? '; Secure' : ''}`)
  return response
}
