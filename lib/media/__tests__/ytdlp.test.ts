// @vitest-environment node
import { describe, it, expect, vi, afterEach } from 'vitest'
import { EventEmitter } from 'events'
import type { ChildProcess } from 'child_process'

type FakeProc = Omit<ChildProcess, 'stdout' | 'stderr'> & { stdout: EventEmitter; stderr: EventEmitter }

vi.mock('child_process', () => ({ spawn: vi.fn() }))
vi.mock('fs/promises', () => ({ mkdir: vi.fn().mockResolvedValue(undefined) }))

function makeFakeProc(stdout: string, exitCode: number) {
  const proc = new EventEmitter() as FakeProc
  proc.stdout = new EventEmitter()
  proc.stderr = new EventEmitter()
  setTimeout(() => {
    proc.stdout.emit('data', Buffer.from(stdout))
    proc.emit('close', exitCode)
  }, 0)
  return proc as unknown as ChildProcess
}

vi.hoisted(() => { process.env.INGEST_PROXY = 'http://localhost:3128' })

describe('downloadVideo', () => {
  afterEach(() => {
    vi.clearAllMocks()
    vi.unstubAllEnvs()
  })

  it('resolves with mediaPath on success', async () => {
    const { spawn } = await import('child_process')
    vi.mocked(spawn).mockImplementation(() => makeFakeProc('/data/media/abc123.mp4\n', 0))
    const { downloadVideo } = await import('../ytdlp')
    const result = await downloadVideo('https://instagram.com/reel/test', 'abc123')
    expect(vi.mocked(spawn).mock.calls[0][1]?.slice(-2)).toEqual(['--', 'https://instagram.com/reel/test'])
    expect(result.mediaPath).toBe('/data/media/abc123.mp4')
  })

  it('prefers merged 1080p mp4 and falls back to progressive formats', async () => {
    const { spawn } = await import('child_process')
    vi.mocked(spawn).mockImplementation(() => makeFakeProc('/data/media/abc123.mp4\n', 0))
    const { downloadVideo } = await import('../ytdlp')
    await downloadVideo('https://youtu.be/test', 'abc123')
    const args = vi.mocked(spawn).mock.calls[0][1] as string[]
    expect(args[args.indexOf('--format') + 1]).toMatch(/^bv\*\[height<=1080\].*\+ba.*\/b\[protocol=https\]\[ext=mp4\]/)
    expect(args[args.indexOf('--merge-output-format') + 1]).toBe('mp4')
  })

  it('passes only allowlisted environment variables to the downloader', async () => {
    vi.stubEnv('ADMIN_PASSWORD', 'test-admin-value')
    vi.stubEnv('JWT_SECRET', 'test-session-value')
    const { spawn } = await import('child_process')
    vi.mocked(spawn).mockImplementation(() => makeFakeProc('/data/media/abc123.mp4\n', 0))
    const { downloadVideo } = await import('../ytdlp')
    await downloadVideo('https://instagram.com/reel/test', 'abc123')
    const options = vi.mocked(spawn).mock.calls[0][2]
    expect(options?.env).toHaveProperty('PATH')
    expect(options?.env).not.toHaveProperty('ADMIN_PASSWORD')
    expect(options?.env).not.toHaveProperty('JWT_SECRET')
  })

  it('rejects on non-zero exit code', async () => {
    const { spawn } = await import('child_process')
    vi.mocked(spawn).mockImplementation(() => makeFakeProc('', 1))
    const { downloadVideo } = await import('../ytdlp')
    await expect(downloadVideo('https://bad-url', 'id1')).rejects.toThrow('yt-dlp exited')
  })

  it('rejects when exit 0 but no output path', async () => {
    const { spawn } = await import('child_process')
    vi.mocked(spawn).mockImplementation(() => makeFakeProc('', 0))
    const { downloadVideo } = await import('../ytdlp')
    await expect(downloadVideo('https://any', 'id3')).rejects.toThrow('no output path')
  })

  it('rejects when yt-dlp fails to spawn', async () => {
    const { spawn } = await import('child_process')
    const proc = new EventEmitter() as FakeProc
    proc.stdout = new EventEmitter()
    proc.stderr = new EventEmitter()
    setTimeout(() => proc.emit('error', new Error('ENOENT')), 0)
    vi.mocked(spawn).mockImplementation(() => proc as unknown as ChildProcess)
    const { downloadVideo } = await import('../ytdlp')
    await expect(downloadVideo('https://any', 'id2')).rejects.toThrow('not found or failed to start')
  })
})
