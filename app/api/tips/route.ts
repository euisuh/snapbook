import { NextRequest, NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/admin-auth'
import { db } from '@/lib/db'
import { tips, tipCategories } from '@/lib/db/schema'
import { createId } from '@paralleldrive/cuid2'
import { MAX_NOTES, MAX_TITLE, constraintError, pageNumber, tipPage, validCategoryIds } from '@/lib/tips'
import { mediaRef, storedFile } from '@/lib/paths'
import { generateThumbnail } from '@/lib/media/thumbnail'
import { removeMedia } from '@/lib/media/cleanup'
import { publicSourceUrl } from '@/lib/source-video'

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams
  const page = pageNumber(params.get('page'))
  // Admin listing: also returns tips whose media ref is invalid, so they can still be deleted.
  const includeBroken = params.get('all') === '1'
  if (includeBroken) {
    const denied = await requireAdmin(request)
    if (denied) return denied
  }
  const { items, hasNext } = tipPage({ page, includeBroken, categoryId: params.get('category') ?? undefined, query: params.get('q') ?? undefined })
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
  if (typeof title !== 'string' || !title.trim() || title.length > MAX_TITLE ||
      !mediaType || !tips.mediaType.enumValues.includes(mediaType) ||
      !media || !/^\/data\/(media|frames)\//.test(media) ||
      (thumbPath != null && !thumb?.startsWith('/data/thumbs/')) ||
      (notes != null && (typeof notes !== 'string' || notes.length > MAX_NOTES)) ||
      (videoId != null && typeof videoId !== 'string') ||
      (frameTimeMs != null && (!Number.isSafeInteger(frameTimeMs) || frameTimeMs < 0)) ||
      (sourceUrl != null && !source) ||
      !validCategoryIds(categoryIds)) {
    return NextResponse.json({ error: 'Invalid tip fields' }, { status: 400 })
  }

  // Never publish a path that is not a real file, or a frame that belongs to another video.
  const [mediaFile, thumbFile] = await Promise.all([storedFile(media), thumb ? storedFile(thumb) : null])
  const frameOwner = media.startsWith('/data/frames/') ? media.split('/')[3] : null
  if (!mediaFile || (thumb && !thumbFile) || (frameOwner !== null && frameOwner !== videoId)) {
    return NextResponse.json({ error: 'Media file not found' }, { status: 400 })
  }

  const id = createId()
  let thumbRef = thumb
  if (!thumbRef && frameOwner !== null) {
    // Frame tips get a 640px thumbnail so the gallery does not load full frames. Best effort.
    thumbRef = await generateThumbnail(mediaFile, id).then(() => `/data/thumbs/${id}.jpg`, () => null)
  }
  try {
    db.transaction((tx) => {
      tx.insert(tips).values({
        id, title: title.trim(), notes, mediaType, mediaPath: media, thumbPath: thumbRef,
        videoId, frameTimeMs, sourceUrl: source, status: 'ready', createdAt: Date.now(),
      }).run()
      if (categoryIds.length) {
        tx.insert(tipCategories).values(categoryIds.map((categoryId) => ({ tipId: id, categoryId }))).run()
      }
    })
  } catch (error) {
    if (thumbRef && thumbRef !== thumb) removeMedia(thumbRef)
    if (!constraintError(error)) throw error
    return NextResponse.json({ error: 'Unknown category or video' }, { status: 400 })
  }
  return NextResponse.json({ id }, { status: 201 })
}
