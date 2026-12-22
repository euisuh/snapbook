export function clipTarget(origin, source, seconds) {
  const site = URL.parse(origin)
  const video = URL.parse(source)
  if (!site || site.username || site.password || !(site.protocol === 'https:' ||
      (site.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(site.hostname)))) {
    throw new Error('Enter an HTTPS or localhost Snapbook address.')
  }
  if (video?.protocol !== 'https:' || video.port || video.username || video.password ||
      !/^(?:(?:www\.|m\.)?youtube\.com|youtu\.be|(?:www\.)?instagram\.com|(?:(?:www|vm|vt)\.)?tiktok\.com)$/.test(video.hostname)) {
    throw new Error('Open a YouTube, Instagram or TikTok video first.')
  }
  const target = new URL('/admin', site.origin)
  target.searchParams.set('clip', video.href)
  target.searchParams.set('timeMs', String(Number.isFinite(seconds) && seconds >= 0 ? Math.floor(seconds * 1000) : 0))
  return target
}
