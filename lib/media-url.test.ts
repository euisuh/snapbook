import { expect, it } from 'vitest'
import { isVideo } from './media-url'

it.each(['mp4', 'mov', 'webm'])('treats .%s under /data/media as video', (ext) => {
  expect(isVideo(`/data/media/x.${ext}`)).toBe(true)
})
it('rejects images and non-media dirs', () => {
  expect(isVideo('/data/media/x.jpg')).toBe(false)
  expect(isVideo('/data/thumbs/x.webm')).toBe(false)
})
