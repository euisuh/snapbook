// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

describe('interrupted ingests', () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); delete globalThis.__db })

  it('marks them failed on startup and removes their partial files', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'snapbook-'))
    vi.stubEnv('DATA_DIR', dir)
    vi.stubEnv('MEDIA_DIR', '')
    vi.stubEnv('THUMBS_DIR', '')
    vi.stubEnv('DATABASE_URL', path.join(dir, 'db.sqlite'))
    delete process.env.MEDIA_DIR
    delete process.env.THUMBS_DIR
    vi.resetModules()
    delete globalThis.__db
    const first = await import('@/lib/db')
    first.db.$client.prepare("INSERT INTO ingested_videos (id, source_url, status, created_at) VALUES ('abc123', 'u', 'processing', 1)").run()
    first.db.$client.close()

    const media = path.join(dir, 'media')
    mkdirSync(media, { recursive: true })
    mkdirSync(path.join(dir, 'frames', 'abc123'), { recursive: true })
    for (const f of ['abc123.mp4.part', 'abc123.f137.mp4']) writeFileSync(path.join(media, f), 'x')

    vi.resetModules()
    delete globalThis.__db
    const { db } = await import('@/lib/db')
    expect(db.$client.prepare("SELECT status FROM ingested_videos WHERE id='abc123'").get()).toEqual({ status: 'error' })
    const { removeFailedIngestFiles } = await import('@/lib/media/cleanup')
    expect(removeFailedIngestFiles()).toBe(1)
    expect(existsSync(path.join(media, 'abc123.mp4.part'))).toBe(false)
    expect(existsSync(path.join(media, 'abc123.f137.mp4'))).toBe(false)
    expect(existsSync(path.join(dir, 'frames', 'abc123'))).toBe(false)
    db.$client.close()
  })
})
