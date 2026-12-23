import path from 'node:path'
import { realpath, stat } from 'node:fs/promises'

export const DATA_DIR = path.resolve(/* turbopackIgnore: true */ process.env.DATA_DIR ?? './data')
export const MEDIA_DIR = path.resolve(/* turbopackIgnore: true */ process.env.MEDIA_DIR ?? path.join(DATA_DIR, 'media'))
export const THUMBS_DIR = path.resolve(/* turbopackIgnore: true */ process.env.THUMBS_DIR ?? path.join(DATA_DIR, 'thumbs'))
export const FRAMES_DIR = path.join(DATA_DIR, 'frames')

const folders = { media: MEDIA_DIR, thumbs: THUMBS_DIR, frames: FRAMES_DIR }

export function storagePath(segments: string[]) {
  const [folder, ...parts] = segments
  if (!Object.hasOwn(folders, folder) || !parts.length ||
      parts.some((part) => !part || part === '.' || part === '..' || /[/\\\0]/.test(part))) return null
  return path.join(folders[folder as keyof typeof folders], ...parts)
}

export async function existingStorageFile(segments: string[]) {
  const file = storagePath(segments)
  if (!file) return null
  const root = folders[segments[0] as keyof typeof folders]
  const [actual, actualRoot] = await Promise.all([realpath(/* turbopackIgnore: true */ file), realpath(/* turbopackIgnore: true */ root)])
  return actual.startsWith(actualRoot + path.sep) ? actual : null
}

/** Real path of a stored ref ('/data/<folder>/...') if it is a regular file inside its root, else null. */
export async function storedFile(ref: string) {
  const actual = await existingStorageFile(ref.slice(6).split('/')).catch(() => null)
  return actual && (await stat(actual).catch(() => null))?.isFile() ? actual : null
}

export function mediaRef(value: string) {
  if (value.startsWith('/data/') && storagePath(value.slice(6).split('/'))) return value
  for (const [folder, root] of Object.entries(folders)) {
    const relative = path.relative(root, path.resolve(value))
    const segments = [folder, ...relative.split(path.sep)]
    if (storagePath(segments)) return '/data/' + segments.join('/')
  }
  return null
}
