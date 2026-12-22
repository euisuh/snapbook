export function mediaUrl(mediaPath: string) {
  return '/api/media/' + mediaPath.slice('/data/'.length).split('/').map(encodeURIComponent).join('/')
}

export interface ReviewFrame {
  mediaPath: string
  url: string
  timeMs: number | null
}
