import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import * as schema from './schema'
import { seedCategories } from './seed'
import path from 'path'
import fs from 'fs'
import { DATA_DIR, mediaRef } from '@/lib/paths'

const DB_PATH = process.env.DATABASE_URL ?? path.join(DATA_DIR, 'db.sqlite')

function createTables(sqlite: Database.Database) {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS ingested_videos (
      id TEXT PRIMARY KEY,
      source_url TEXT NOT NULL,
      media_path TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      error_msg TEXT,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS categories (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      is_preset INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS tips (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      notes TEXT,
      media_type TEXT NOT NULL CHECK (media_type IN ('video_frame', 'screenshot')),
      media_path TEXT NOT NULL,
      thumb_path TEXT,
      video_id TEXT REFERENCES ingested_videos(id),
      frame_time_ms INTEGER,
      source_url TEXT,
      status TEXT NOT NULL DEFAULT 'ready' CHECK (status IN ('pending', 'ready', 'error')),
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS tip_categories (
      tip_id TEXT NOT NULL REFERENCES tips(id) ON DELETE CASCADE,
      category_id TEXT NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
      PRIMARY KEY (tip_id, category_id)
    );
  `)
}

declare global {
  var __db: ReturnType<typeof drizzle<typeof schema>> | undefined
}

function initDb() {
  const dir = path.dirname(DB_PATH)
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })

  const sqlite = new Database(DB_PATH)
  sqlite.pragma('busy_timeout = 5000') // parallel `next build` workers open the DB at once
  sqlite.pragma('journal_mode = WAL')
  sqlite.pragma('foreign_keys = ON')
  sqlite.function('casefold', { deterministic: true }, (value: string | null) => value?.toLowerCase() ?? '')
  sqlite.function('valid_media_ref', { deterministic: true }, (value: string) => Number(mediaRef(value) !== null))
  createTables(sqlite)

  if (process.env.NEXT_PHASE !== 'phase-production-build') {
    sqlite.prepare("UPDATE ingested_videos SET status = 'error', error_msg = ? WHERE status IN ('pending', 'processing')")
      .run('Processing was interrupted. Submit the video again.')
  }

  const db = drizzle(sqlite, { schema })
  seedCategories(db)
  return db
}

export const db = globalThis.__db ?? (globalThis.__db = initDb())
