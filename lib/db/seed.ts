import { eq } from 'drizzle-orm'
import { categories, settings } from './schema'
import type { BetterSQLite3Database } from 'drizzle-orm/better-sqlite3'
import { createId } from '@paralleldrive/cuid2'

const PRESET_CATEGORIES = [
  'Lighting',
  'Composition',
  'Exposure',
  'Color',
  'Focus',
  'Editing',
  'Equipment',
  'Other',
]

// Seed once: a renamed or deleted preset must not come back on the next start.
export function seedCategories(db: BetterSQLite3Database<Record<string, unknown>>) {
  if (db.select().from(settings).where(eq(settings.key, 'presets_seeded')).get()) return
  const mark = () => db.insert(settings).values({ key: 'presets_seeded', value: '1' }).run()
  // Installs from before this flag already hold their presets.
  if (db.select().from(categories).where(eq(categories.isPreset, true)).get()) return mark()
  for (const name of PRESET_CATEGORIES) {
    db.insert(categories)
      .values({ id: createId(), name, isPreset: true })
      .onConflictDoNothing()
      .run()
  }
  mark()
}
