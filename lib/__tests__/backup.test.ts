// @vitest-environment node
import { afterAll, describe, expect, it } from 'vitest'
import Database from 'better-sqlite3'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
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
})
