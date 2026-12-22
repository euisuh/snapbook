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

export function publicSourceUrl(value: unknown, timeMs?: number | null) {
  const url = typeof value === 'string' ? URL.parse(value) : null
  if (!url || !['http:', 'https:'].includes(url.protocol)) return null
  const youtube = ['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be'].includes(url.hostname)
  const video = youtube && url.pathname === '/watch' ? url.searchParams.get('v') : null
  const seconds = youtube ? url.searchParams.get('t') : null
  url.username = ''
  url.password = ''
  url.search = ''
  url.hash = ''
  if (video) url.searchParams.set('v', video)
  if (youtube && timeMs != null && Number.isSafeInteger(timeMs) && timeMs >= 0) {
    url.searchParams.set('t', String(Math.floor(timeMs / 1000)))
  } else if (seconds && /^\d+s?$/.test(seconds)) {
    url.searchParams.set('t', seconds)
  }
  return url.href
}
