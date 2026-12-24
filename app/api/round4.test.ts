// @vitest-environment node
import { describe, it, expect, afterAll } from 'vitest'
import { rmSync } from 'node:fs'

const root = (() => {
  process.env.DATABASE_URL = ':memory:'
  process.env.ADMIN_PASSWORD = 'test-password-123'
  process.env.JWT_SECRET = 'test-secret-for-unit-tests-32chars'
  const fs = process.getBuiltinModule('node:fs'), os = process.getBuiltinModule('node:os')
  const dir = fs.mkdtempSync(os.tmpdir() + '/snapbook-r4-')
  process.env.DATA_DIR = dir
  return dir
})()
afterAll(() => rmSync(root, { recursive: true, force: true }))

describe('preset seeding', () => {
  it('does not bring back a renamed or deleted preset on restart', async () => {
    const { db } = await import('@/lib/db')
    const { seedCategories } = await import('@/lib/db/seed')
    const { categories } = await import('@/lib/db/schema')
    const { eq } = await import('drizzle-orm')
    const presets = () => db.select().from(categories).where(eq(categories.isPreset, true)).all()
    expect(presets()).toHaveLength(8)
    const lighting = presets().find((c) => c.name === 'Lighting')!
    db.update(categories).set({ name: 'Light' }).where(eq(categories.id, lighting.id)).run()
    db.delete(categories).where(eq(categories.name, 'Other')).run()
    seedCategories(db)
    const names = presets().map((c) => c.name)
    expect(names).not.toContain('Lighting')
    expect(names).not.toContain('Other')
    expect(names).toContain('Light')
    expect(names).toHaveLength(7)
  })
})

describe('session epoch', () => {
  it('rejects a token after logout even if the epoch is rolled back like a restore', async () => {
    const { db } = await import('@/lib/db')
    const { settings } = await import('@/lib/db/schema')
    const { signToken, verifyToken, bumpSessionEpoch, sessionEpoch } = await import('@/lib/auth')
    const old = sessionEpoch()
    const token = await signToken()
    expect(await verifyToken(token)).toBe(true)
    bumpSessionEpoch()
    expect(sessionEpoch()).not.toBe(old)
    db.insert(settings).values({ key: 'session_epoch', value: String(old) })
      .onConflictDoUpdate({ target: settings.key, set: { value: String(old) } }).run()
    // Rolled back to the old value, the token passes again; bump must never land on a value a restore can hold.
    bumpSessionEpoch()
    expect(await verifyToken(token)).toBe(false)
  })
})
