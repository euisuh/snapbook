import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import * as schema from './schema'
import { seedCategories } from './seed'
import path from 'path'
import fs from 'fs'
import { DATA_DIR, mediaRef } from '@/lib/paths'

const DB_PATH = process.env.DATABASE_URL ?? path.join(DATA_DIR, 'db.sqlite')

declare global {
  var __db: ReturnType<typeof drizzle<typeof schema>> | undefined
}

function initDb() {
  const dir = path.dirname(DB_PATH)
  if (!fs.existsSync(/* turbopackIgnore: true */ dir)) fs.mkdirSync(/* turbopackIgnore: true */ dir, { recursive: true })

  const sqlite = new Database(/* turbopackIgnore: true */ DB_PATH)
  sqlite.pragma('busy_timeout = 5000') // parallel `next build` workers open the DB at once
  sqlite.pragma('journal_mode = WAL')
  sqlite.pragma('foreign_keys = ON')
  sqlite.function('casefold', { deterministic: true }, (value: string | null) => value?.toLowerCase() ?? '')
  sqlite.function('valid_media_ref', { deterministic: true }, (value: string) => Number(mediaRef(value) !== null))
  const db = drizzle(sqlite, { schema })
  // Existing v0.1 volumes match 0000_baseline (idempotent DDL), so they upgrade in place.
  migrate(db, { migrationsFolder: process.env.MIGRATIONS_DIR ?? path.join(/* turbopackIgnore: true */ process.cwd(), 'drizzle') })

  if (process.env.NEXT_PHASE !== 'phase-production-build') {
    sqlite.prepare("UPDATE ingested_videos SET status = 'error', error_msg = ? WHERE status IN ('pending', 'processing')")
      .run('Processing was interrupted. Submit the video again.')
  }

  seedCategories(db)
  return db
}

export const db = globalThis.__db ?? (globalThis.__db = initDb())
