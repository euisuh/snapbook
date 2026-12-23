import { db } from '@/lib/db'
import { ingestedVideos, tips } from '@/lib/db/schema'
import { eq, ne } from 'drizzle-orm'
import { mediaRef } from '@/lib/paths'
import { ingestMediaRefs, removeIngestFiles, tipMediaRefs } from '@/lib/media/cleanup'
import { NextRequest, NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/admin-auth'
import { getIngest } from '@/lib/ingest'

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin(request)
  if (denied) return denied
  const { id } = await params
  const video = await getIngest(id)
  return video ? NextResponse.json(video) : NextResponse.json({ error: 'Not found' }, { status: 404 })
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin(request)
  if (denied) return denied
  const { id } = await params
  const video = db.select().from(ingestedVideos).where(eq(ingestedVideos.id, id)).get()
  if (!video) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  if (video.status === 'pending' || video.status === 'processing' || globalThis.snapbookCaptureId === id) {
    return NextResponse.json({ error: 'Video is processing' }, { status: 409 })
  }

  const refs = ingestMediaRefs(id, video.mediaPath)
  if (db.select({ id: tips.id }).from(tips).where(eq(tips.videoId, id)).get() ||
      [...tipMediaRefs()].some((ref) => ref && (refs.has(ref) || ref.startsWith('/data/frames/' + id + '/')))) {
    return NextResponse.json({ error: 'A tip still references this video or its files' }, { status: 409 })
  }
  const otherSources = db.select({ media: ingestedVideos.mediaPath }).from(ingestedVideos)
    .where(ne(ingestedVideos.id, id)).all()
  for (const { media } of otherSources) {
    const ref = media && mediaRef(media)
    if (ref) refs.delete(ref)
  }
  // Row first: if SQLite fails the ingest stays intact. Leftover files from a failed removal are swept later.
  db.delete(ingestedVideos).where(eq(ingestedVideos.id, id)).run()
  try {
    removeIngestFiles(id, refs)
  } catch (error) {
    console.error('Could not remove ingest files; the orphan sweep will retry', id, error)
  }
  return NextResponse.json({ ok: true })
}
