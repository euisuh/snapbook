import bcrypt from 'bcryptjs'
import { SignJWT, jwtVerify } from 'jose'
import { createHash } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { db } from '@/lib/db'
import { settings } from '@/lib/db/schema'

// Thrown when auth env vars are missing. Callers must fail closed (500), never fall back.
export class AuthConfigError extends Error {
  name = 'AuthConfigError'
}

const MIN_SECRET_LENGTH = 32

export function getJwtSecret(): Uint8Array {
  const secret = process.env.JWT_SECRET
  if (!secret || secret.length < MIN_SECRET_LENGTH) {
    throw new AuthConfigError(`JWT_SECRET must be set to at least ${MIN_SECRET_LENGTH} characters`)
  }
  // Login itself fails closed without ADMIN_PASSWORD (getPasswordHash), so '' never signs a usable session.
  const password = process.env.ADMIN_PASSWORD ?? ''
  // Bound to the password: changing ADMIN_PASSWORD invalidates every session.
  return createHash('sha256').update(secret).update('\0').update(password).digest()
}

// Lazy singleton — hashed once on first call, reused after
let _hash: string | null = null
function getPasswordHash(): string {
  if (_hash) return _hash
  const password = process.env.ADMIN_PASSWORD
  if (!password) throw new AuthConfigError('ADMIN_PASSWORD must be set')
  _hash = bcrypt.hashSync(password, 10)
  return _hash
}

export async function verifyPassword(password: string): Promise<boolean> {
  return bcrypt.compare(password, getPasswordHash())
}

// Tokens carry the epoch they were issued in; bumping it signs out every session.
export function sessionEpoch(): number {
  const row = db.select().from(settings).where(eq(settings.key, 'session_epoch')).get()
  return row ? Number(row.value) : 0
}

export function bumpSessionEpoch() {
  const value = String(Date.now()) // never repeats, so a restored older epoch can't revive old tokens
  db.insert(settings).values({ key: 'session_epoch', value }).onConflictDoUpdate({ target: settings.key, set: { value } }).run()
}

export async function signToken(): Promise<string> {
  return new SignJWT({ role: 'admin', epoch: sessionEpoch() })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('24h')
    .sign(getJwtSecret())
}

// Returns false for a bad token; throws AuthConfigError if the secret is missing.
export async function verifyToken(token: string): Promise<boolean> {
  const secret = getJwtSecret()
  try {
    const { payload } = await jwtVerify(token, secret, { algorithms: ['HS256'] })
    return payload.epoch === sessionEpoch()
  } catch {
    return false
  }
}
