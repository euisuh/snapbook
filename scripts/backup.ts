import path from 'node:path'
import { DATA_DIR, FRAMES_DIR, MEDIA_DIR, THUMBS_DIR } from '../lib/paths'
import { exportLibrary, restoreLibrary } from '../lib/backup'

const [command, archive, target] = process.argv.slice(2)
if (command === 'export' && archive) {
  exportLibrary(archive, {
    db: process.env.DATABASE_URL ?? path.join(DATA_DIR, 'db.sqlite'), media: MEDIA_DIR, thumbs: THUMBS_DIR, frames: FRAMES_DIR,
  })
  console.log(`Wrote ${path.resolve(archive)}`)
} else if (command === 'restore' && archive && target) {
  const manifest = restoreLibrary(archive, path.resolve(target))
  console.log(`Restored ${manifest.tips} tips into ${path.resolve(target)}. Start Snapbook with DATA_DIR=${path.resolve(target)}.`)
} else {
  console.error('Usage: npm run backup -- export <archive.tar.gz>\n       npm run backup -- restore <archive.tar.gz> <new-directory>')
  process.exit(1)
}
