// @vitest-environment node
import { runInNewContext } from 'node:vm'
import { expect, it, vi } from 'vitest'
import { clipBookmarklet } from './clip-bookmarklet'
import { sourceMoment, sourceVideoUrl } from './source-video'

it('opens Snapbook with the current source and timestamp', () => {
  const open = vi.fn()
  const href = 'https://www.youtube.com/watch?v=example&list=watchlist'
  runInNewContext(clipBookmarklet('https://snapbook.example').slice('javascript:'.length), {
    URL, location: { href }, document: { querySelector: () => ({ currentTime: 12.25 }) }, window: { open },
  })
  const target = new URL(open.mock.calls[0][0])
  expect(target.origin + target.pathname).toBe('https://snapbook.example/admin')
  expect(target.searchParams.get('clip')).toBe(href)
  expect(target.searchParams.get('timeMs')).toBe('12250')
  expect(sourceMoment(href, 12250)).toBe(href + '&t=12')
})

it('accepts supported HTTPS hosts and rejects other destinations', () => {
  expect(sourceVideoUrl('https://youtu.be/example')).toBeInstanceOf(URL)
  expect(sourceVideoUrl('https://youtube.com.example.com/watch?v=test')).toBeNull()
  expect(sourceVideoUrl('https://127.0.0.1/video')).toBeNull()
  expect(sourceVideoUrl('http://www.youtube.com/watch?v=test')).toBeNull()
})
