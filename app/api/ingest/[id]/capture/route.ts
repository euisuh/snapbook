import { NextRequest, NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/admin-auth'
import { db } from '@/lib/db'
import { ingestedVideos } from '@/lib/db/schema'
import { createId } from '@paralleldrive/cuid2'
import { eq } from 'drizzle-orm'
import { extractFrameAt } from '@/lib/media/ffmpeg'
import { existingStorageFile, mediaRef } from '@/lib/paths'
import { mediaUrl } from '@/lib/media-url'

declare global {
  var snapbookCaptureId: string | undefined
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin(request)
  if (denied) return denied
  const { id } = await params
  const body = await request.json().catch(() => null)
  const timeMs = body?.timeMs
  if (typeof timeMs !== 'number' || !Number.isSafeInteger(timeMs) || timeMs < 0) {
    return NextResponse.json({ error: 'timeMs must be a nonnegative integer' }, { status: 400 })
  }

  const video = db.select().from(ingestedVideos).where(eq(ingestedVideos.id, id)).get()
  const ref = video?.mediaPath && mediaRef(video.mediaPath)
  if (video?.status !== 'ready' || !ref) return NextResponse.json({ error: 'Video not found or not ready' }, { status: 404 })
  if (globalThis.snapbookCaptureId) return NextResponse.json({ error: 'Another frame is being captured' }, { status: 429 })
  globalThis.snapbookCaptureId = id
  try {
    const file = await existingStorageFile(ref.slice(6).split('/'))
    if (!file) return NextResponse.json({ error: 'Video file not found' }, { status: 404 })
    const frameId = `${timeMs}_${createId()}`
    const mediaPath = `/data/frames/${id}/manual_${frameId}.jpg`
    await extractFrameAt(file, id, timeMs, frameId)
    return NextResponse.json({ frameId, mediaPath, url: mediaUrl(mediaPath), timeMs })
  } catch {
    return NextResponse.json({ error: 'Could not capture frame at this time' }, { status: 422 })
  } finally {
    globalThis.snapbookCaptureId = undefined
  }
}
