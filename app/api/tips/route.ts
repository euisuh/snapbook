import { NextRequest, NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/admin-auth'
import { db } from '@/lib/db'
import { tips, tipCategories } from '@/lib/db/schema'
import { createId } from '@paralleldrive/cuid2'
import { constraintError, listTips, validCategoryIds } from '@/lib/tips'
import { mediaRef } from '@/lib/paths'

export async function GET(request: NextRequest) {
  return NextResponse.json(listTips({ categoryId: request.nextUrl.searchParams.get('category') ?? undefined }))
}

export async function POST(request: NextRequest) {
  const denied = await requireAdmin(request)
  if (denied) return denied

  const body = await request.json().catch(() => null)
  const { title, notes, mediaType, mediaPath, thumbPath, videoId, frameTimeMs, sourceUrl, categoryIds = [] } = (body ?? {}) as
    Partial<typeof tips.$inferInsert> & { categoryIds?: string[] }
  const media = typeof mediaPath === 'string' ? mediaRef(mediaPath) : null
  const thumb = typeof thumbPath === 'string' ? mediaRef(thumbPath) : null
  if (typeof title !== 'string' || !title.trim() ||
      !mediaType || !tips.mediaType.enumValues.includes(mediaType) ||
      !media || !/^\/data\/(media|frames)\//.test(media) ||
      (thumbPath != null && !thumb?.startsWith('/data/thumbs/')) ||
      (notes != null && typeof notes !== 'string') ||
      (videoId != null && typeof videoId !== 'string') ||
      (frameTimeMs != null && (!Number.isSafeInteger(frameTimeMs) || frameTimeMs < 0)) ||
      (sourceUrl != null && (typeof sourceUrl !== 'string' || !['http:', 'https:'].includes(URL.parse(sourceUrl)?.protocol ?? ''))) ||
      !validCategoryIds(categoryIds)) {
    return NextResponse.json({ error: 'Invalid tip fields' }, { status: 400 })
  }

  const id = createId()
  try {
    db.transaction((tx) => {
      tx.insert(tips).values({
        id, title: title.trim(), notes, mediaType, mediaPath: media, thumbPath: thumb,
        videoId, frameTimeMs, sourceUrl, status: 'ready', createdAt: Date.now(),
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
