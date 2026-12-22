import type { NextRequest } from 'next/server'
import { listTips } from '@/lib/tips'

function xml(value: string) {
  // Strip characters excluded by XML 1.0.
  return value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/gu, '')
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}

export function GET(request: NextRequest) {
  const origin = process.env.NEXT_PUBLIC_URL ?? 'http://localhost:3000'
  const categoryId = request.nextUrl.searchParams.get('category') ?? undefined
  const items = listTips({ categoryId }).slice(0, 50).map((tip) => {
    const link = xml(new URL('/tips/' + encodeURIComponent(tip.id), origin).href)
    return `<item><title>${xml(tip.title)}</title><link>${link}</link><guid>${link}</guid>
    <description>${xml(xml(tip.notes ?? ''))}</description><pubDate>${new Date(tip.createdAt).toUTCString()}</pubDate></item>`
  }).join('\n')
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel><title>Snapbook</title><link>${xml(new URL('/', origin).href)}</link>
<description>Photography tips from Snapbook</description>${items}</channel></rss>`, {
    headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' },
  })
}
