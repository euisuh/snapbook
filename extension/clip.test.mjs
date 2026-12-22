// @vitest-environment node
import { expect, it } from 'vitest'
import { clipTarget } from './clip.mjs'

it('uses the existing admin handoff with the active video timestamp', () => {
  const source = 'https://www.youtube.com/watch?v=sample'
  const target = clipTarget('https://photos.example/', source, 12.345)
  expect(target.origin + target.pathname).toBe('https://photos.example/admin')
  expect(target.searchParams.get('clip')).toBe(source)
  expect(target.searchParams.get('timeMs')).toBe('12345')
  expect(clipTarget('http://localhost:3000', source, undefined).searchParams.get('timeMs')).toBe('0')
})

it('accepts only supported video hosts and secure or loopback Snapbook origins', () => {
  expect(() => clipTarget('http://photos.example', 'https://youtu.be/sample', 0)).toThrow(/HTTPS/)
  expect(() => clipTarget('https://photos.example', 'https://youtube.com.example/watch', 0)).toThrow(/video first/)
})
