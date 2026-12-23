// @vitest-environment node
import { afterAll, expect, it, vi } from 'vitest'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { NextRequest } from 'next/server'

const data = await mkdtemp(path.join(tmpdir(), 'snapbook-video-'))
vi.stubEnv('DATA_DIR', data)
vi.stubEnv('MEDIA_DIR', path.join(data, 'media'))
vi.stubEnv('DATABASE_URL', ':memory:')
vi.stubEnv('JWT_SECRET', 'snapbook-integration-test-session-key')
afterAll(() => rm(data, { recursive: true, force: true }))

const { signToken } = await import('@/lib/auth')
const { POST: upload } = await import('./route')

it('strips location and device metadata from uploaded videos', async () => {
  const src = path.join(data, 'src.mp4')
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=red:s=64x64:d=1:r=10',
    '-metadata', 'location=+37.0-122.0/', '-metadata', 'com.apple.quicktime.location.ISO6709=+37.0-122.0/',
    '-metadata', 'com.apple.quicktime.model=iPhone', '-movflags', 'use_metadata_tags', '-y', src])
  const probe = (file: string) => JSON.stringify(JSON.parse(execFileSync('ffprobe',
    ['-v', 'error', '-show_format', '-show_streams', '-of', 'json', file]).toString()))
  expect(probe(src)).toContain('37.0-122.0')

  const form = new FormData()
  form.set('file', new File([new Uint8Array(await readFile(src))], 'clip.mp4', { type: 'video/mp4' }))
  const response = await upload(new NextRequest('http://localhost/api/upload', {
    method: 'POST', body: form, headers: { cookie: `auth=${await signToken()}` },
  }))
  expect(response.status).toBe(201)
  const { mediaPath } = await response.json()
  const stored = path.join(data, 'media', path.basename(mediaPath))
  const tags = probe(stored)
  expect(tags).not.toContain('37.0-122.0')
  expect(tags).not.toContain('iPhone')
  expect(tags).not.toMatch(/"location"|ISO6709/i)
})
