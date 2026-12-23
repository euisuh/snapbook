import { mediaProcessEnv } from '@/lib/media/process-env'
import { spawn } from 'child_process'
import { mkdir } from 'fs/promises'
import path from 'path'
import { MEDIA_DIR } from '@/lib/paths'

export interface DownloadResult {
  mediaPath: string
}

export async function downloadVideo(url: string, id: string): Promise<DownloadResult> {
  const mediaDir = MEDIA_DIR
  await mkdir(mediaDir, { recursive: true })

  const outputTemplate = path.join(mediaDir, `${id}.%(ext)s`)
  const maxSizeMb = Number(process.env.MAX_VIDEO_SIZE_MB ?? '500')
  if (!Number.isSafeInteger(maxSizeMb) || maxSizeMb < 1 || maxSizeMb > 500) {
    throw new Error('MAX_VIDEO_SIZE_MB must be an integer from 1 to 500')
  }
  const proxy = process.env.INGEST_PROXY
  if (!proxy) throw new Error('INGEST_PROXY must point to a restricted HTTPS CONNECT proxy')

  return new Promise((resolve, reject) => {
    const args = [
      '--ignore-config',
      '--no-plugin-dirs',
      '--no-remote-components',
      '--js-runtimes', 'node',
      '--proxy', proxy,
      '--format', 'bv*[height<=1080][protocol=https][ext=mp4]+ba[protocol=https][ext=m4a]/b[protocol=https][ext=mp4]/b[protocol=https][ext=webm]',
      '--merge-output-format', 'mp4',
      '--socket-timeout', '20',
      '--retries', '1',
      '--no-cache-dir',
      '-o', outputTemplate,
      '--max-filesize', `${maxSizeMb}M`,
      '--no-playlist',
      '--print', 'after_move:filepath',
      '--no-progress',
      '--quiet',
      '--', url,
    ]

    const proc = spawn('yt-dlp', args, {
      timeout: 10 * 60_000, killSignal: 'SIGKILL', stdio: ['ignore', 'pipe', 'pipe'],
      env: mediaProcessEnv(),
    })
    let filepath = ''
    let stderr = ''

    proc.stdout.on('data', (chunk: Buffer) => {
      filepath = (filepath + chunk.toString()).slice(0, 4096)
    })
    proc.stderr.on('data', (chunk: Buffer) => {
      stderr = (stderr + chunk.toString()).slice(-4096)
    })
    proc.on('close', (code) => {
      if (code !== 0) {
        reject(new Error(`yt-dlp exited ${code}: ${stderr.slice(0, 300)}`))
        return
      }
      const mediaPath = filepath.trim()
      if (!mediaPath) {
        reject(new Error('yt-dlp exited 0 but reported no output path'))
        return
      }
      resolve({ mediaPath })
    })
    proc.on('error', (err) => {
      reject(new Error(`yt-dlp not found or failed to start: ${err.message}`))
    })
  })
}
