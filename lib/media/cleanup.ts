import { readdirSync, realpathSync, rmSync, statSync } from 'node:fs'
import path from 'node:path'
import { and, eq, isNull, ne } from 'drizzle-orm'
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

/** Delete leftovers (.part files, frames) of ingests that errored before producing media, e.g. interrupted by a restart. */
export function removeFailedIngestFiles() {
  const rows = db.select({ id: ingestedVideos.id }).from(ingestedVideos)
    .where(and(eq(ingestedVideos.status, 'error'), isNull(ingestedVideos.mediaPath))).all()
  for (const { id } of rows) removeIngestFiles(id, ingestMediaRefs(id))
  return rows.length
}

export function ingestSourceRefs() {
  return new Set(db.select({ id: ingestedVideos.id, media: ingestedVideos.mediaPath }).from(ingestedVideos).all()
    .flatMap(({ id, media }) => [media && mediaRef(media), '/data/thumbs/' + id + '.jpg']))
}

/**
 * Delete files in MEDIA_DIR/THUMBS_DIR older than maxAgeMs that no tip or ingest references.
 * Reclaims uploads whose tip was never created. Files of any ingest row are kept (a running download has no media_path yet).
 */
export function sweepOrphans(maxAgeMs = 24 * 60 * 60 * 1000, now = Date.now()) {
  const keep = new Set([...tipMediaRefs(), ...ingestSourceRefs()])
  const ingestIds = db.select({ id: ingestedVideos.id }).from(ingestedVideos).all().map(({ id }) => id + '.')
  const removed: string[] = []
  for (const [dir, folder] of [[MEDIA_DIR, 'media'], [THUMBS_DIR, 'thumbs']] as const) {
    let entries
    try {
      entries = readdirSync(dir, { withFileTypes: true })
    } catch (error) {
      if (missing(error)) continue
      throw error
    }
    for (const entry of entries) {
      const ref = `/data/${folder}/${entry.name}`
      if (!entry.isFile() || keep.has(ref) || ingestIds.some((prefix) => entry.name.startsWith(prefix))) continue
      try {
        if (now - statSync(path.join(dir, entry.name)).mtimeMs < maxAgeMs) continue
        rmSync(path.join(dir, entry.name), { force: true })
        removed.push(ref)
      } catch (error) {
        console.error('Could not sweep orphan', ref, error)
      }
    }
  }
  // Frame folders of ingests that no longer exist and that no tip uses.
  const frameIds = new Set(ingestIds.map((prefix) => prefix.slice(0, -1)))
  const usedFrames = [...keep].filter((ref) => ref?.startsWith('/data/frames/')).map((ref) => ref!.split('/')[3])
  try {
    for (const entry of readdirSync(FRAMES_DIR, { withFileTypes: true })) {
      const dir = path.join(FRAMES_DIR, entry.name)
      if (!entry.isDirectory() || frameIds.has(entry.name) || usedFrames.includes(entry.name) ||
          now - statSync(dir).mtimeMs < maxAgeMs) continue
      rmSync(dir, { recursive: true, force: true })
      removed.push(`/data/frames/${entry.name}`)
    }
  } catch (error) {
    if (!missing(error)) throw error
  }
  return removed
}
