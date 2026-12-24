import { mediaProcessEnv } from '@/lib/media/process-env'
import { spawn } from 'node:child_process'
import { mkdir, readdir, rm, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { FRAMES_DIR } from '@/lib/paths'

const localVideo = ['-protocol_whitelist', 'file', '-format_whitelist', 'mov,matroska,webm']

function runFfmpeg(args: string[], description: string, onLine?: (line: string) => void, timeout = 120_000) {
  return new Promise<void>((resolve, reject) => {
    const proc = spawn('ffmpeg', ['-nostdin', '-y', ...args], {
      timeout, killSignal: 'SIGKILL', stdio: ['ignore', 'ignore', 'pipe'], env: mediaProcessEnv(),
    })
    let tail = ''
    let partial = ''
    proc.stderr.on('data', (chunk: Buffer) => {
      const text = chunk.toString()
      tail = (tail + text).slice(-400)
      if (onLine) {
        const lines = (partial + text).split('\n')
        partial = (lines.pop() ?? '').slice(-2048)
        lines.forEach(onLine)
      }
    })
    proc.on('close', (code) => {
      if (code !== 0) reject(new Error(`${description}: ${tail}`))
      else resolve()
    })
    proc.on('error', reject)
  })
}

export async function extractSceneFrames(videoPath: string, videoId: string, threshold = 0.4) {
  const dir = path.join(FRAMES_DIR, videoId)
  await mkdir(dir, { recursive: true })
  const timestamps: number[] = []
  await runFfmpeg([
    ...localVideo, '-i', videoPath,
    '-vf', `select='gt(scene,${threshold})',scale=1280:1280:force_original_aspect_ratio=decrease,showinfo`,
    '-fps_mode', 'vfr', '-frames:v', '100', path.join(dir, '%04d.jpg'),
  ], 'ffmpeg scene detect failed', (line) => {
    const match = /\bn:\s*(\d+)\s+pts:.*?\bpts_time:([\d.e+-]+)/.exec(line)
    if (match && Number(match[1]) < 100) {
      timestamps[Number(match[1])] = Math.max(0, Math.round(Number(match[2]) * 1000))
    }
  }, 10 * 60_000) // scene detect decodes the whole video; long 1080p sources outlast the 2 min default
  await writeFile(path.join(dir, 'timestamps.json'), JSON.stringify(timestamps))
  const files = await readdir(dir)
  return files.filter((file) => /^\d{4}\.jpg$/.test(file)).sort().map((file) => path.join(dir, file))
}

export async function extractFrameAt(videoPath: string, videoId: string, timeMs: number, frameId: string) {
  const dir = path.join(FRAMES_DIR, videoId)
  await mkdir(dir, { recursive: true })
  const framePath = path.join(dir, `manual_${frameId}.jpg`)
  await runFfmpeg([
    '-ss', (timeMs / 1000).toFixed(3), ...localVideo, '-i', videoPath,
    '-frames:v', '1', '-vf', 'scale=1280:1280:force_original_aspect_ratio=decrease', '-q:v', '2', framePath,
  ], 'Frame extraction failed')
  if (!(await stat(framePath)).size) {
    await rm(framePath, { force: true }) // else getIngest lists the empty file as a frame
    throw new Error('No frame at this time')
  }
  return framePath
}

export async function generateVideoThumbnail(videoPath: string, thumbPath: string) {
  await mkdir(path.dirname(thumbPath), { recursive: true })
  await runFfmpeg([
    ...localVideo, '-i', videoPath,
    '-frames:v', '1', '-vf', 'scale=640:-2', '-q:v', '3', thumbPath,
  ], 'Video thumbnail generation failed')
}
