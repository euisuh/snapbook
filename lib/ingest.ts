import path from 'node:path'
import { readdir, readFile } from 'node:fs/promises'
import { eq } from 'drizzle-orm'
import { db } from '@/lib/db'
import { ingestedVideos } from '@/lib/db/schema'
import { FRAMES_DIR, mediaRef } from '@/lib/paths'
import { mediaUrl, type ReviewFrame } from '@/lib/media-url'

export async function getIngest(id: string) {
  const video = db.select().from(ingestedVideos).where(eq(ingestedVideos.id, id)).get()
  if (!video) return null
  const { mediaPath, ...info } = video
  const ref = mediaPath && mediaRef(mediaPath)
  const dir = path.join(FRAMES_DIR, id)
  const frames: ReviewFrame[] = []
  if (video.status === 'ready') {
    const [files, timestamps] = await Promise.all([
      readdir(dir).catch(() => []),
      readFile(path.join(dir, 'timestamps.json'), 'utf8').then((text) => JSON.parse(text) as (number | null)[]).catch(() => []),
    ])
    for (const file of files.sort()) {
      const scene = /^(\d{4})\.jpg$/.exec(file)
      const manual = /^manual_(?:(\d+)_)?[a-zA-Z0-9]+\.jpg$/.exec(file)
      if (!scene && !manual) continue
      const mediaPath = `/data/frames/${id}/${file}`
      const timeMs = scene ? timestamps[Number(scene[1]) - 1] ?? null : manual?.[1] ? Number(manual[1]) : null
      frames.push({ mediaPath, url: mediaUrl(mediaPath), timeMs })
    }
  }
  return { ...info, frames, videoUrl: ref && video.status === 'ready' ? mediaUrl(ref) : null }
}
