import { NextRequest, NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/admin-auth'
import { db } from '@/lib/db'
import { tips, tipCategories } from '@/lib/db/schema'
import { createId } from '@paralleldrive/cuid2'
import { constraintError, pageNumber, tipPage, validCategoryIds } from '@/lib/tips'
import { mediaRef } from '@/lib/paths'
import { publicSourceUrl } from '@/lib/source-video'

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams
  const page = pageNumber(params.get('page'))
  const { items, hasNext } = tipPage({ page, categoryId: params.get('category') ?? undefined, query: params.get('q') ?? undefined })
  const headers = new Headers()
  if (hasNext) {
    const next = new URLSearchParams(params)
    next.set('page', String(page + 1))
    headers.set('Link', `</api/tips?${next}>; rel="next"`)
  }
  return NextResponse.json(items, { headers })
}

export async function POST(request: NextRequest) {
  const denied = await requireAdmin(request)
  if (denied) return denied

  const body = await request.json().catch(() => null)
  const { title, notes, mediaType, mediaPath, thumbPath, videoId, frameTimeMs, sourceUrl, categoryIds = [] } = (body ?? {}) as
    Partial<typeof tips.$inferInsert> & { categoryIds?: string[] }
  const media = typeof mediaPath === 'string' ? mediaRef(mediaPath) : null
  const thumb = typeof thumbPath === 'string' ? mediaRef(thumbPath) : null
  const source = publicSourceUrl(sourceUrl, frameTimeMs)
  if (typeof title !== 'string' || !title.trim() ||
      !mediaType || !tips.mediaType.enumValues.includes(mediaType) ||
      !media || !/^\/data\/(media|frames)\//.test(media) ||
      (thumbPath != null && !thumb?.startsWith('/data/thumbs/')) ||
      (notes != null && typeof notes !== 'string') ||
      (videoId != null && typeof videoId !== 'string') ||
      (frameTimeMs != null && (!Number.isSafeInteger(frameTimeMs) || frameTimeMs < 0)) ||
      (sourceUrl != null && !source) ||
      !validCategoryIds(categoryIds)) {
    return NextResponse.json({ error: 'Invalid tip fields' }, { status: 400 })
  }

  const id = createId()
  try {
    db.transaction((tx) => {
      tx.insert(tips).values({
        id, title: title.trim(), notes, mediaType, mediaPath: media, thumbPath: thumb,
        videoId, frameTimeMs, sourceUrl: source, status: 'ready', createdAt: Date.now(),
      }).run()
      if (categoryIds.length) {
        tx.insert(tipCategories).values(categoryIds.map((categoryId) => ({ tipId: id, categoryId }))).run()
      }
    })
  } catch (error) {
    if (!constraintError(error)) throw error
    return NextResponse.json({ error: 'Unknown category or video' }, { status: 400 })
  }
  return NextResponse.json({ id }, { status: 201 })
}
