import { and, asc, desc, eq } from 'drizzle-orm'
import { db } from '@/lib/db'
import { categories, tips, tipCategories } from '@/lib/db/schema'
import { mediaRef } from '@/lib/paths'

export function listTips({ categoryId, id }: { categoryId?: string; id?: string } = {}) {
  const rows = db.select({ tip: tips, category: categories }).from(tips)
    .leftJoin(tipCategories, eq(tips.id, tipCategories.tipId))
    .leftJoin(categories, eq(categories.id, tipCategories.categoryId))
    .where(and(eq(tips.status, 'ready'), id ? eq(tips.id, id) : undefined,
      categoryId ? eq(tips.id, db.select({ id: tipCategories.tipId }).from(tipCategories)
        .where(and(eq(tipCategories.tipId, tips.id), eq(tipCategories.categoryId, categoryId)))) : undefined))
    .orderBy(desc(tips.createdAt), asc(categories.name)).all()

  const results = new Map<string, typeof tips.$inferSelect & { categories: (typeof categories.$inferSelect)[] }>()
  for (const { tip, category } of rows) {
    let result = results.get(tip.id)
    if (!result) {
      const mediaPath = mediaRef(tip.mediaPath)
      if (!mediaPath) continue
      result = { ...tip, mediaPath, thumbPath: tip.thumbPath && mediaRef(tip.thumbPath), categories: [] }
      results.set(tip.id, result)
    }
    if (category) result.categories.push(category)
  }
  return [...results.values()]
}

export function validCategoryIds(ids: unknown): ids is string[] {
  return Array.isArray(ids) && ids.length <= 100 &&
    ids.every((id) => typeof id === 'string' && id.length > 0) && new Set(ids).size === ids.length
}

export function constraintError(error: unknown) {
  return error instanceof Error && 'code' in error && error.code === 'SQLITE_CONSTRAINT_FOREIGNKEY'
}
