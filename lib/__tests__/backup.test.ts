// @vitest-environment node
import { afterAll, describe, expect, it } from 'vitest'
import Database from 'better-sqlite3'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { exportLibrary, restoreLibrary } from '../backup'

const root = mkdtempSync(path.join(tmpdir(), 'snapbook-backup-test-'))
afterAll(() => rmSync(root, { recursive: true, force: true }))

describe('backup', () => {
  it('round-trips the database and media, and refuses unsafe targets and archives', () => {
    const src = path.join(root, 'src')
    for (const dir of ['media', 'thumbs']) mkdirSync(path.join(src, dir), { recursive: true })
    writeFileSync(path.join(src, 'media/a.jpg'), 'image-bytes')
    writeFileSync(path.join(src, 'thumbs/a.jpg'), 'thumb-bytes')
    const sqlite = new Database(path.join(src, 'db.sqlite'))
    sqlite.exec("CREATE TABLE tips (id TEXT, title TEXT); INSERT INTO tips VALUES ('t1', 'Rule of thirds')")
    sqlite.close()

    const archive = path.join(root, 'lib.tar.gz')
    exportLibrary(archive, {
      db: path.join(src, 'db.sqlite'), media: path.join(src, 'media'), thumbs: path.join(src, 'thumbs'), frames: path.join(src, 'frames'),
    })
    const out = path.join(root, 'restored')
    expect(restoreLibrary(archive, out)).toMatchObject({ format: 'snapbook-backup', tips: 1 })
    expect(readFileSync(path.join(out, 'media/a.jpg'), 'utf8')).toBe('image-bytes')
    const restored = new Database(path.join(out, 'db.sqlite'), { readonly: true })
    expect(restored.prepare('SELECT title FROM tips').get()).toEqual({ title: 'Rule of thirds' })
    restored.close()

    expect(() => restoreLibrary(archive, out)).toThrow(/non-empty/)

    writeFileSync(path.join(root, 'evil.txt'), 'x')
    const evil = path.join(root, 'evil.tar.gz')
    execFileSync('tar', ['-czPf', evil, path.join(root, 'evil.txt')])
    expect(() => restoreLibrary(evil, path.join(root, 'never'))).toThrow(/unexpected entry/)
  })

  it('refuses archives that contain symlinks', () => {
    const stage = path.join(root, 'linky')
    mkdirSync(path.join(stage, 'media'), { recursive: true })
    symlinkSync('/etc', path.join(stage, 'media/x'))
    const archive = path.join(root, 'linky.tar.gz')
    execFileSync('tar', ['-czf', archive, '-C', stage, 'media'])
    expect(() => restoreLibrary(archive, path.join(root, 'never-links'))).toThrow(/links and special files/)
  })

  it('leaves no target behind when the archive is truncated or invalid, and allows a retry', () => {
    const src = path.join(root, 'trunc-src')
    mkdirSync(src, { recursive: true })
    const sqlite = new Database(path.join(src, 'db.sqlite'))
    sqlite.exec("CREATE TABLE tips (id TEXT); INSERT INTO tips VALUES ('t1')")
    sqlite.close()
    const good = path.join(root, 'trunc-good.tar.gz')
    exportLibrary(good, { db: path.join(src, 'db.sqlite'), media: path.join(src, 'm'), thumbs: path.join(src, 't'), frames: path.join(src, 'f') })
    const bytes = readFileSync(good)
    const bad = path.join(root, 'trunc-bad.tar.gz')
    writeFileSync(bad, bytes.subarray(0, Math.floor(bytes.length / 2)))
    const target = path.join(root, 'trunc-target')
    expect(() => restoreLibrary(bad, target)).toThrow()
    expect(existsSync(target)).toBe(false)
    expect(readdirSync(root).filter((name) => name.startsWith('.restore-'))).toEqual([])
    expect(restoreLibrary(good, target).tips).toBe(1)
  })

  it('writes a fresh session epoch into the restored database', () => {
    const src = path.join(root, 'epoch-src')
    mkdirSync(src, { recursive: true })
    const sqlite = new Database(path.join(src, 'db.sqlite'))
    sqlite.exec("CREATE TABLE tips (id TEXT); CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL); INSERT INTO settings VALUES ('session_epoch', '3')")
    sqlite.close()
    const archive = path.join(root, 'epoch.tar.gz')
    exportLibrary(archive, { db: path.join(src, 'db.sqlite'), media: path.join(src, 'media'), thumbs: path.join(src, 'thumbs'), frames: path.join(src, 'frames') })
    const out = path.join(root, 'epoch-out')
    restoreLibrary(archive, out)
    const restored = new Database(path.join(out, 'db.sqlite'), { readonly: true })
    const { value } = restored.prepare("SELECT value FROM settings WHERE key = 'session_epoch'").get() as { value: string }
    restored.close()
    expect(Number(value)).toBeGreaterThan(1_000_000)
  })
})
