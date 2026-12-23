// @vitest-environment node
import { describe, expect, it } from 'vitest'
import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import { readFileSync } from 'node:fs'
import path from 'node:path'

const migrationsFolder = path.resolve(__dirname, '../../../drizzle')
// Exactly what v0.1.x created at startup (CREATE TABLE IF NOT EXISTS in lib/db/index.ts).
const v010 = readFileSync(path.join(migrationsFolder, '0000_baseline.sql'), 'utf8').replaceAll('--> statement-breakpoint', '')

describe('migrations', () => {
  it('upgrades a v0.1.0 database in place, keeping data and merging case-duplicate categories', () => {
    const sqlite = new Database(':memory:')
    sqlite.pragma('foreign_keys = ON')
    sqlite.exec(v010)
    sqlite.exec(`
      INSERT INTO categories VALUES ('a','Lighting',1), ('b','lighting',0), ('c','Mood',0);
      INSERT INTO tips (id,title,media_type,media_path,created_at) VALUES ('t1','x','screenshot','/data/media/t1.jpg',1), ('t2','y','screenshot','/data/media/t2.jpg',2);
      INSERT INTO tip_categories VALUES ('t1','a'), ('t2','b'), ('t2','c');
    `)
    const db = drizzle(sqlite)
    migrate(db, { migrationsFolder })
    migrate(db, { migrationsFolder }) // idempotent on restart

    expect(sqlite.prepare('SELECT id FROM categories ORDER BY id').all()).toEqual([{ id: 'a' }, { id: 'c' }])
    expect(sqlite.prepare('SELECT tip_id, category_id FROM tip_categories ORDER BY 1, 2').all())
      .toEqual([{ tip_id: 't1', category_id: 'a' }, { tip_id: 't2', category_id: 'a' }, { tip_id: 't2', category_id: 'c' }])
    expect(sqlite.prepare('SELECT count(*) AS n FROM tips').get()).toEqual({ n: 2 })
    expect(() => sqlite.prepare("INSERT INTO categories VALUES ('d','MOOD',0)").run()).toThrow(/UNIQUE/)
  })

  it('creates the full schema on an empty database', () => {
    const sqlite = new Database(':memory:')
    migrate(drizzle(sqlite), { migrationsFolder })
    const names = sqlite.prepare("SELECT name FROM sqlite_master WHERE type='index' AND name LIKE 'tips_%'").all()
    expect(names).toHaveLength(3)
  })
})
