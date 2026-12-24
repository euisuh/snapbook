import { expect, it } from 'vitest'
import nextConfig from './next.config'

it('sets security headers on every route', async () => {
  const [rule] = await nextConfig.headers!()
  const h = Object.fromEntries(rule.headers.map((x) => [x.key, x.value]))
  expect(rule.source).toBe('/(.*)')
  expect(h['Content-Security-Policy']).toBe("frame-ancestors 'none'")
  expect(h['X-Content-Type-Options']).toBe('nosniff')
  expect(h['Referrer-Policy']).toBe('strict-origin-when-cross-origin')
  expect(h['Permissions-Policy']).toContain('camera=()')
})
