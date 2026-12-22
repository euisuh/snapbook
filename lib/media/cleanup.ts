import { readdirSync, realpathSync, rmSync } from 'node:fs'
import path from 'node:path'
import { ne } from 'drizzle-orm'
import { db } from '@/lib/db'
import { ingestedVideos, tips } from '@/lib/db/schema'
import { FRAMES_DIR, MEDIA_DIR, THUMBS_DIR, mediaRef, storagePath } from '@/lib/paths'

export function tipMediaRefs(excludeId?: string) {
  return new Set(db.select({ media: tips.mediaPath, thumb: tips.thumbPath }).from(tips)
    .where(excludeId ? ne(tips.id, excludeId) : undefined).all()
    .flatMap(({ media, thumb }) => [media, thumb]).map((value) => value && mediaRef(value)))
}

function missing(error: unknown) {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT'
}

function readMediaDirectory() {
  try {
    return readdirSync(MEDIA_DIR, { withFileTypes: true })
  } catch (error) {
    if (!missing(error)) throw error
    return []
  }
}

export function ingestMediaRefs(id: string, storedMedia?: string | null) {
  if (!/^[a-zA-Z0-9_-]+$/.test(id)) throw new Error('Invalid ingest ID')
  const files = readMediaDirectory()
  const storedRef = storedMedia && mediaRef(storedMedia)
  return new Set([
    ...files.filter((file) => !file.isDirectory() && file.name.startsWith(id + '.'))
      .map((file) => '/data/media/' + file.name),
    ...(storedRef?.startsWith('/data/media/') ? [storedRef] : []),
    '/data/thumbs/' + id + '.jpg',
  ])
}

export function removeMedia(ref: string) {
  const segments = ref.slice(6).split('/')
  const file = storagePath(segments)
  if (!file) return
  const root = { media: MEDIA_DIR, frames: FRAMES_DIR, thumbs: THUMBS_DIR }[segments[0]]
  if (!root) return
  try {
    const parent = realpathSync(path.dirname(file))
    const actualRoot = realpathSync(root)
    if (parent === actualRoot || parent.startsWith(actualRoot + path.sep)) {
      rmSync(file, { force: true })
    }
  } catch (error) {
    if (!missing(error)) throw error
  }
}

export function removeIngestFiles(id: string, refs: Set<string>) {
  for (const ref of refs) removeMedia(ref)
  rmSync(path.join(FRAMES_DIR, id), { recursive: true, force: true })
}

export function ingestSourceRefs() {
  return new Set(db.select({ id: ingestedVideos.id, media: ingestedVideos.mediaPath }).from(ingestedVideos).all()
    .flatMap(({ id, media }) => [media && mediaRef(media), '/data/thumbs/' + id + '.jpg']))
}
