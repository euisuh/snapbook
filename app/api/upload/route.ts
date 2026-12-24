import { mediaProcessEnv } from '@/lib/media/process-env'
import { NextRequest, NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/admin-auth'
import { mkdir, open, rm } from 'node:fs/promises'
import { createWriteStream } from 'node:fs'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import path from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { createId } from '@paralleldrive/cuid2'
import sharp from 'sharp'
import { generateThumbnail } from '@/lib/media/thumbnail'
import { generateVideoThumbnail } from '@/lib/media/ffmpeg'
import { MEDIA_DIR, THUMBS_DIR } from '@/lib/paths'
import { ingestMediaRefs, ingestSourceRefs, removeMedia, tipMediaRefs } from '@/lib/media/cleanup'
import { mediaUrl } from '@/lib/media-url'
import { eq } from 'drizzle-orm'
import { db } from '@/lib/db'
import { ingestedVideos } from '@/lib/db/schema'

const formats = {
  'image/jpeg': ['jpg', 'jpeg'], 'image/png': ['png', 'png'], 'image/webp': ['webp', 'webp'],
  'video/mp4': ['mp4', 'isom'], 'video/quicktime': ['mov', 'qt  '],
} as const
const MAX_BYTES = 100 * 1024 * 1024
const MAX_REQUEST_BYTES = MAX_BYTES + 64 * 1024

export async function POST(request: NextRequest) {
  const denied = await requireAdmin(request)
  if (denied) return denied
  const tooLarge = () => NextResponse.json({ error: 'File too large (max 100MB)' }, { status: 413 })
  if (Number(request.headers.get('content-length')) > MAX_REQUEST_BYTES) return tooLarge()
  let bytes = 0
  const body = request.body?.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      bytes += chunk.byteLength
      if (bytes > MAX_REQUEST_BYTES) controller.error(new Error('Upload exceeds request limit'))
      else controller.enqueue(chunk)
    },
  }))
  const formData = await new Response(body, { headers: request.headers }).formData().catch(() => null)
  if (bytes > MAX_REQUEST_BYTES) return tooLarge()
  if (!formData) return NextResponse.json({ error: 'Invalid form data' }, { status: 400 })

  const file = formData.get('file')
  if (!(file instanceof File)) return NextResponse.json({ error: 'file required' }, { status: 400 })
  if (!Object.hasOwn(formats, file.type)) return NextResponse.json({ error: 'Unsupported file type' }, { status: 400 })
  if (file.size > MAX_BYTES) return tooLarge()

  const [ext, expected] = formats[file.type as keyof typeof formats]
  const image = file.type.startsWith('image/')
  const id = createId()
  const name = `${id}.${ext}`
  const storedPath = path.join(/* turbopackIgnore: true */ MEDIA_DIR, name)
  const tempPath = path.join(MEDIA_DIR, `${id}.upload`)
  await mkdir(MEDIA_DIR, { recursive: true })
  try {
    // formData() above buffers the body (<=100MB); this only avoids a second in-memory copy.
    await pipeline(Readable.fromWeb(file.stream() as never), createWriteStream(tempPath))
    if (image) {
      const decoded = sharp(tempPath, { limitInputPixels: 40_000_000 })
      if ((await decoded.metadata()).format !== expected) throw new Error('Wrong format')
      await decoded.autoOrient().toFile(storedPath)
      await generateThumbnail(storedPath, id)
    } else {
      const head = Buffer.alloc(12)
      const handle = await open(tempPath)
      try { await handle.read(head, 0, 12, 0) } finally { await handle.close() }
      if (head.toString('ascii', 4, 8) !== 'ftyp' ||
          (head.toString('ascii', 8, 12) === 'qt  ') !== (ext === 'mov')) throw new Error('Wrong format')
      await promisify(execFile)('ffmpeg', [
        '-nostdin', '-v', 'error', '-xerror', '-protocol_whitelist', 'file', '-f', 'mov',
        '-i', tempPath, '-map', '0:v:0', '-frames:v', '1', '-f', 'null', '-',
      ], { timeout: 30_000, killSignal: 'SIGKILL', maxBuffer: 64 * 1024, env: mediaProcessEnv() })
      // Remux without metadata: iPhone/Android clips carry GPS, device and time tags that /api/media would publish.
      await promisify(execFile)('ffmpeg', [
        '-nostdin', '-v', 'error', '-protocol_whitelist', 'file', '-f', 'mov', '-i', tempPath,
        '-map', '0:v:0', '-map', '0:a?', '-c', 'copy', '-map_metadata', '-1', '-map_chapters', '-1',
        '-movflags', '+faststart', storedPath,
      ], { timeout: 60_000, killSignal: 'SIGKILL', maxBuffer: 64 * 1024, env: mediaProcessEnv() })
      // Poster frame so share previews and gallery cards never need the video itself.
      await generateVideoThumbnail(storedPath, path.join(THUMBS_DIR, `${id}.jpg`))
    }
  } catch {
    await Promise.all([rm(storedPath, { force: true }), rm(path.join(THUMBS_DIR, `${id}.jpg`), { force: true })])
    return NextResponse.json({ error: 'Could not validate or process file' }, { status: 400 })
  } finally {
    await rm(tempPath, { force: true })
  }

  const mediaPath = `/data/media/${name}`
  const thumbPath = `/data/thumbs/${id}.jpg`
  return NextResponse.json({
    id, mediaPath, thumbPath, mediaType: image ? 'screenshot' : 'video_frame',
    mediaUrl: mediaUrl(mediaPath), thumbUrl: mediaUrl(thumbPath),
  }, { status: 201 })
}

// Called by the add-tip form when tip creation fails after a successful upload.
export async function DELETE(request: NextRequest) {
  const denied = await requireAdmin(request)
  if (denied) return denied
  const body = await request.json().catch(() => null)
  const id = body?.id
  if (typeof id !== 'string' || !/^[a-z0-9]{10,40}$/.test(id)) return NextResponse.json({ error: 'Invalid upload id' }, { status: 400 })
  // An ingest id names a download that may still be in flight; DELETE /api/ingest/[id] owns that cleanup.
  if (db.select({ id: ingestedVideos.id }).from(ingestedVideos).where(eq(ingestedVideos.id, id)).get()) {
    return NextResponse.json({ error: 'Id belongs to a video ingest' }, { status: 409 })
  }
  const refs = ingestMediaRefs(id)
  const used = new Set([...tipMediaRefs(), ...ingestSourceRefs()])
  for (const ref of refs) if (!used.has(ref)) removeMedia(ref)
  return NextResponse.json({ ok: true })
}
