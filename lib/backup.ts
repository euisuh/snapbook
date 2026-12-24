import Database from 'better-sqlite3'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, rmdirSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

const FOLDERS = ['media', 'thumbs', 'frames'] as const
const ALLOWED = new RegExp(`^(\\./)?(db\\.sqlite|manifest\\.json|(${FOLDERS.join('|')})(/.*)?)$`)

export interface Manifest {
  format: 'snapbook-backup'
  version: 1
  createdAt: string
  tips: number
}

/** Writes one .tar.gz holding a consistent SQLite snapshot, the media folders and a manifest. */
export function exportLibrary(archive: string, dirs: { db: string; media: string; thumbs: string; frames: string }) {
  const stage = mkdtempSync(path.join(tmpdir(), 'snapbook-export-'))
  try {
    const sqlite = new Database(dirs.db, { readonly: true })
    try {
      sqlite.exec(`VACUUM INTO '${path.join(stage, 'db.sqlite').replaceAll("'", "''")}'`) // safe while the app is running
      const { n } = sqlite.prepare('SELECT count(*) AS n FROM tips').get() as { n: number }
      const manifest: Manifest = { format: 'snapbook-backup', version: 1, createdAt: new Date().toISOString(), tips: n }
      writeFileSync(path.join(stage, 'manifest.json'), JSON.stringify(manifest, null, 2))
    } finally {
      sqlite.close()
    }
    const present = FOLDERS.filter((name) => existsSync(dirs[name]))
    for (const name of present) symlinkSync(dirs[name], path.join(stage, name))
    try {
      execFileSync('tar', ['-czhf', path.resolve(archive), '-C', stage, 'db.sqlite', 'manifest.json', ...present])
    } catch (err) {
      // GNU tar exits 1 when a file changed or vanished mid-read (live app deleting media); the archive is still usable.
      if ((err as { status?: number }).status !== 1 ||
        !execFileSync('tar', ['-tzf', path.resolve(archive)], { encoding: 'utf8' }).split('\n').includes('db.sqlite')) throw err
    }
  } finally {
    rmSync(stage, { recursive: true, force: true })
  }
}

/** Restores into a new or empty directory. Run the app on it to apply any newer migrations. */
export function restoreLibrary(archive: string, target: string) {
  const entries = execFileSync('tar', ['-tzf', path.resolve(archive)], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).split('\n').filter(Boolean)
  // Only regular files and directories: a link could make a later export follow it out of the data dir.
  const types = execFileSync('tar', ['-tvzf', path.resolve(archive)], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).split('\n').filter(Boolean)
  const link = types.find((line) => !'-d'.includes(line[0]))
  if (link) throw new Error(`Refusing archive: links and special files are not allowed (${link.slice(0, 80)})`)
  const bad = entries.find((entry) => !ALLOWED.test(entry) || entry.split('/').includes('..'))
  if (bad) throw new Error(`Refusing archive: unexpected entry ${bad}`)
  if (existsSync(target) && readdirSync(target).length) throw new Error(`Refusing to restore into non-empty ${target}`)
  // Extract and validate beside the target, then rename: a failed restore never leaves a half-written target.
  mkdirSync(path.dirname(path.resolve(target)), { recursive: true })
  const stage = mkdtempSync(path.join(path.dirname(path.resolve(target)), '.restore-'))
  try {
    execFileSync('tar', ['-xzf', path.resolve(archive), '--no-same-owner', '-C', stage])
    const manifest = JSON.parse(readFileSync(path.join(stage, 'manifest.json'), 'utf8')) as Manifest
    if (manifest.format !== 'snapbook-backup' || manifest.version !== 1) throw new Error('Unsupported backup manifest')
    const sqlite = new Database(path.join(stage, 'db.sqlite'), { readonly: true })
    try {
      if (sqlite.pragma('integrity_check', { simple: true }) !== 'ok') throw new Error('Restored database failed integrity check')
    } finally {
      sqlite.close()
    }
    // Fresh epoch: tokens issued before the backup was taken must not validate again.
    const rw = new Database(path.join(stage, 'db.sqlite'))
    try {
      if (rw.prepare("SELECT 1 FROM sqlite_master WHERE name = 'settings'").get()) {
        rw.prepare("INSERT INTO settings (key, value) VALUES ('session_epoch', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(String(Date.now()))
      }
    } finally {
      rw.close()
    }
    if (existsSync(target)) rmdirSync(target) // empty, checked above
    renameSync(stage, target)
    return manifest
  } catch (error) {
    rmSync(stage, { recursive: true, force: true })
    throw error
  }
}
