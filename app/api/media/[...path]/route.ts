import { NextRequest, NextResponse } from 'next/server'
import { open } from 'node:fs/promises'
import path from 'node:path'
import { Readable } from 'node:stream'
import mime from 'mime-types'
import { and, eq, inArray, or } from 'drizzle-orm'
import { db } from '@/lib/db'
import { tips } from '@/lib/db/schema'
import { existingStorageFile, storagePath } from '@/lib/paths'
import { requireAdmin } from '@/lib/admin-auth'

function byteRange(header: string, size: number) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header)
  if (!match || !size || (!match[1] && !match[2])) return null
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]))
  const end = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1
  return start <= end ? { start, end } : null
}

async function serve(
  request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> },
  head = false
) {
  const { path: segments } = await params
  const file = storagePath(segments)
  const error = (message: string, status: number) => head
    ? new NextResponse(null, { status }) : NextResponse.json({ error: message }, { status })
  const notFound = () => error('Not found', 404)
  if (!file) return error('Forbidden', 403)
  const actual = await existingStorageFile(segments).catch(() => null)
  if (!actual) return notFound()
  const contentType = mime.lookup(file)
  if (!contentType || !/^(image\/(jpeg|png|webp)|video\/)/.test(contentType)) return notFound()

  const relative = path.relative(process.cwd(), file)
  const refs = ['/data/' + segments.join('/'), file, relative, './' + relative]
  const published = db.select({ id: tips.id }).from(tips).where(and(eq(tips.status, 'ready'),
    or(inArray(tips.mediaPath, refs), inArray(tips.thumbPath, refs))
  )).get()
  if (!published) {
    const denied = await requireAdmin(request)
    if (denied) return notFound()
  }

  const handle = await open(actual, 'r').catch(() => null)
  if (!handle) return notFound()
  const stat = await handle.stat().catch(() => null)
  if (!stat?.isFile()) {
    await handle.close()
    return notFound()
  }

  const rangeHeader = request.headers.get('range')
  const range = rangeHeader === null ? null : byteRange(rangeHeader, stat.size)
  const headers = new Headers({
    'Accept-Ranges': 'bytes',
    'Content-Type': contentType,
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'private, no-store',
  })
  if (rangeHeader !== null && !range) {
    await handle.close()
    headers.set('Content-Range', `bytes */${stat.size}`)
    return new NextResponse(null, { status: 416, headers })
  }
  if (range) headers.set('Content-Range', `bytes ${range.start}-${range.end}/${stat.size}`)
  headers.set('Content-Length', String(range ? range.end - range.start + 1 : stat.size))
  if (head) {
    await handle.close()
    return new NextResponse(null, { status: range ? 206 : 200, headers })
  }
  const stream = Readable.toWeb(handle.createReadStream(range ?? {})) as ReadableStream<Uint8Array>
  return new NextResponse(stream, { status: range ? 206 : 200, headers })
}

export const GET = (request: NextRequest, context: Parameters<typeof serve>[1]) => serve(request, context)
export const HEAD = (request: NextRequest, context: Parameters<typeof serve>[1]) => serve(request, context, true)
