// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { NextRequest } from 'next/server'
import { GET } from './route'

function get(...segments: string[]) {
  return GET(new NextRequest(`http://localhost/api/media/${segments.join('/')}`), {
    params: Promise.resolve({ path: segments }),
  })
}

describe('GET /api/media/[...path]', () => {
  it('refuses the SQLite database and its WAL files', async () => {
    expect((await get('db.sqlite')).status).toBe(403)
    expect((await get('db.sqlite-wal')).status).toBe(403)
  })

  it('refuses traversal out of the served folders', async () => {
    expect((await get('media', '..', 'db.sqlite')).status).toBe(403)
    expect((await get('..', 'etc', 'passwd')).status).toBe(403)
  })

  it('looks up files in the served folders', async () => {
    expect((await get('thumbs', 'missing.jpg')).status).toBe(404)
  })
})
