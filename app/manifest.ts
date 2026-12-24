import type { MetadataRoute } from 'next'

// Share target: "Share → Snapbook" on a phone opens /admin?clip=<link> (same flow as the bookmarklet).
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Snapbook',
    short_name: 'Snapbook',
    start_url: '/',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#18181b',
    icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
    share_target: { action: '/admin', method: 'GET', params: { url: 'clip', text: 'text' } },
  } as MetadataRoute.Manifest
}
