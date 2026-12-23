import { ingestMediaRefs, removeIngestFiles } from '@/lib/media/cleanup'
import { NextRequest, NextResponse, after } from 'next/server'
import { requireAdmin } from '@/lib/admin-auth'
import { db } from '@/lib/db'
import { ingestedVideos } from '@/lib/db/schema'
import { createId } from '@paralleldrive/cuid2'
import { desc, eq } from 'drizzle-orm'
import { downloadVideo } from '@/lib/media/ytdlp'
import { extractSceneFrames, generateVideoThumbnail } from '@/lib/media/ffmpeg'
import { mediaRef, THUMBS_DIR } from '@/lib/paths'
import { sourceVideoUrl } from '@/lib/source-video'
import path from 'node:path'

declare global {
  var snapbookIngestActive: boolean | undefined
}

export async function GET(request: NextRequest) {
  const denied = await requireAdmin(request)
  if (denied) return denied
  const { id, sourceUrl, status, errorMsg, createdAt } = ingestedVideos
  const requested = Number(request.nextUrl.searchParams.get('limit'))
  const limit = Number.isInteger(requested) && requested > 0 ? Math.min(requested, 200) : 200
  return NextResponse.json(db.select({ id, sourceUrl, status, errorMsg, createdAt })
    .from(ingestedVideos).orderBy(desc(createdAt)).limit(limit).all())
}

export async function POST(request: NextRequest) {
  const denied = await requireAdmin(request)
  if (denied) return denied
  const body = await request.json().catch(() => null)
  const url = sourceVideoUrl(body?.url)
  if (!url) return NextResponse.json({ error: 'Use an HTTPS video URL from YouTube, Instagram or TikTok' }, { status: 400 })
  if (!process.env.INGEST_PROXY) return NextResponse.json({ error: 'Video ingest requires a configured proxy' }, { status: 503 })
  if (globalThis.snapbookIngestActive) return NextResponse.json({ error: 'Another video is processing' }, { status: 429 })
  const id = createId()
  db.insert(ingestedVideos).values({
    id, sourceUrl: url.href, status: 'processing', createdAt: Date.now(),
  }).run()
  globalThis.snapbookIngestActive = true
  after(async () => {
    let stage = 'Video download'
    try {
      const { mediaPath } = await downloadVideo(url.href, id)
      const ref = mediaRef(mediaPath)
      if (!ref?.startsWith('/data/media/')) throw new Error('Downloader returned an invalid media path')
      stage = 'Scene extraction'
      await extractSceneFrames(mediaPath, id)
      stage = 'Video thumbnail generation'
      await generateVideoThumbnail(mediaPath, path.join(THUMBS_DIR, `${id}.jpg`))
      db.update(ingestedVideos).set({ mediaPath: ref, status: 'ready' }).where(eq(ingestedVideos.id, id)).run()
    } catch (error) {
      console.error('Ingest failed', error)
      try {
        removeIngestFiles(id, ingestMediaRefs(id))
      } catch (cleanupError) {
        console.error('Failed to clean up ingest files', cleanupError)
      }
      db.update(ingestedVideos).set({
        status: 'error', errorMsg: `${stage} failed. Check the server log for details.`,
      }).where(eq(ingestedVideos.id, id)).run()
    } finally {
      globalThis.snapbookIngestActive = false
    }
  })
  return NextResponse.json({ id }, { status: 202 })
}
