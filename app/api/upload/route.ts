import { mediaProcessEnv } from '@/lib/media/process-env'
import { NextRequest, NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/admin-auth'
import { mkdir, writeFile, rm } from 'node:fs/promises'
import path from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { createId } from '@paralleldrive/cuid2'
import sharp from 'sharp'
import { generateThumbnail } from '@/lib/media/thumbnail'
import { MEDIA_DIR, THUMBS_DIR } from '@/lib/paths'
import { mediaUrl } from '@/lib/media-url'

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
  const storedPath = path.join(MEDIA_DIR, name)
  const tempPath = path.join(MEDIA_DIR, `${id}.upload`)
  const buffer = Buffer.from(await file.arrayBuffer())
  await mkdir(MEDIA_DIR, { recursive: true })
  try {
    if (image) {
      const decoded = sharp(buffer, { limitInputPixels: 40_000_000 })
      if ((await decoded.metadata()).format !== expected) throw new Error('Wrong format')
      await decoded.autoOrient().toFile(storedPath)
      await generateThumbnail(storedPath, id)
    } else {
      if (buffer.toString('ascii', 4, 8) !== 'ftyp' ||
          (buffer.toString('ascii', 8, 12) === 'qt  ') !== (ext === 'mov')) throw new Error('Wrong format')
      await writeFile(tempPath, buffer)
      await promisify(execFile)('ffmpeg', [
        '-nostdin', '-v', 'error', '-xerror', '-protocol_whitelist', 'file', '-f', 'mov',
        '-i', tempPath, '-map', '0:v:0', '-frames:v', '1', '-f', 'null', '-',
      ], { timeout: 30_000, killSignal: 'SIGKILL', maxBuffer: 64 * 1024, env: mediaProcessEnv() })
      await writeFile(storedPath, buffer)
    }
  } catch {
    await Promise.all([rm(storedPath, { force: true }), rm(path.join(THUMBS_DIR, `${id}.jpg`), { force: true })])
    return NextResponse.json({ error: 'Could not validate or process file' }, { status: 400 })
  } finally {
    if (!image) await rm(tempPath, { force: true })
  }

  const mediaPath = `/data/media/${name}`
  const thumbPath = image ? `/data/thumbs/${id}.jpg` : null
  return NextResponse.json({
    id, mediaPath, thumbPath, mediaType: image ? 'screenshot' : 'video_frame',
    mediaUrl: mediaUrl(mediaPath), thumbUrl: thumbPath && mediaUrl(thumbPath),
  }, { status: 201 })
}
