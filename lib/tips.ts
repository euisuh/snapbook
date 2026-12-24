import { and, asc, desc, eq, exists, inArray, or, sql } from 'drizzle-orm'
import { db } from '@/lib/db'
import { categories, tips, tipCategories } from '@/lib/db/schema'
import { mediaRef } from '@/lib/paths'
import { publicSourceUrl } from '@/lib/source-video'

type Filters = { categoryId?: string; id?: string; query?: string; includeBroken?: boolean }
const PAGE_SIZE = 24

export const MAX_TITLE = 200
export const MAX_NOTES = 10_000
export const MAX_CATEGORY_NAME = 60

export function pageNumber(value: unknown) {
  const page = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : 1
  return Number.isSafeInteger(page * PAGE_SIZE) && page > 0 ? page : 1
}

export function tipPage({ page, ...filters }: Filters & { page: number }) {
  const items = listTips({ ...filters, limit: PAGE_SIZE + 1, offset: (page - 1) * PAGE_SIZE })
  return { items: items.slice(0, PAGE_SIZE), hasNext: items.length > PAGE_SIZE }
}

export function listTips({ categoryId, id, query, includeBroken, limit = PAGE_SIZE, offset = 0 }: Filters & {
  limit?: number; offset?: number
} = {}) {
  // Cap length and term count: each term adds an OR to one AND, and SQLite fails past ~1000 expression depth.
  const terms = [...new Set(query?.slice(0, 200).toLowerCase().split(/\s+/).filter(Boolean))].slice(0, 8)
  const page = db.select({ id: tips.id }).from(tips)
    .where(and(eq(tips.status, 'ready'), includeBroken ? undefined : sql`valid_media_ref(${tips.mediaPath}) = 1`, id ? eq(tips.id, id) : undefined,
      categoryId ? exists(db.select({ id: tipCategories.tipId }).from(tipCategories)
        .where(and(eq(tipCategories.tipId, tips.id), eq(tipCategories.categoryId, categoryId)))) : undefined,
      ...terms.map((term) => or(sql`instr(casefold(${tips.title}), ${term}) > 0`,
        sql`instr(casefold(${tips.notes}), ${term}) > 0`))))
    .orderBy(desc(tips.createdAt), asc(tips.id)).limit(limit).offset(offset)

  const rows = db.select({ tip: tips, category: categories }).from(tips)
    .leftJoin(tipCategories, eq(tips.id, tipCategories.tipId))
    .leftJoin(categories, eq(categories.id, tipCategories.categoryId))
    .where(inArray(tips.id, page))
    .orderBy(desc(tips.createdAt), asc(tips.id), asc(categories.name)).all()

  const results = new Map<string, typeof tips.$inferSelect & { mediaMissing?: boolean; categories: (typeof categories.$inferSelect)[] }>()
  for (const { tip, category } of rows) {
    let result = results.get(tip.id)
    if (!result) {
      const mediaPath = mediaRef(tip.mediaPath)
      if (!mediaPath && !includeBroken) continue
      result = { ...tip, mediaPath: mediaPath ?? '', mediaMissing: !mediaPath, thumbPath: tip.thumbPath && mediaRef(tip.thumbPath),
        sourceUrl: publicSourceUrl(tip.sourceUrl, tip.frameTimeMs), categories: [] }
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
