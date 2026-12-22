const sourceHosts = new Set([
  'youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be',
  'instagram.com', 'www.instagram.com', 'tiktok.com', 'www.tiktok.com', 'vm.tiktok.com', 'vt.tiktok.com',
])

export function sourceVideoUrl(value: unknown) {
  const url = typeof value === 'string' && value.length <= 2048 ? URL.parse(value) : null
  return url && url.protocol === 'https:' && !url.port && !url.username && !url.password &&
    sourceHosts.has(url.hostname) ? url : null
}

export function sourceMoment(value: string, timeMs: number | null) {
  const url = sourceVideoUrl(value)
  if (!url) return null
  if (timeMs != null && (url.hostname === 'youtu.be' || url.hostname.endsWith('youtube.com'))) {
    url.searchParams.set('t', String(Math.floor(timeMs / 1000)))
  }
  return url.href
}
