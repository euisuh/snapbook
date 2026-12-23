'use client'
import { useState } from 'react'
import Image from 'next/image'

const PHI = 0.618034
export const GUIDES = {
  thirds: 'Rule of thirds',
  golden: 'Golden ratio',
  diagonals: 'Diagonals',
  center: 'Center cross',
} as const
export type Guide = keyof typeof GUIDES

/** Guide lines as [x1,y1,x2,y2] on a 0-100 square that is stretched over the image. */
export function guideLines(guide: Guide): [number, number, number, number][] {
  const p = (n: number) => Math.round(n * 1e4) / 1e2
  const grid = (a: number, b: number): [number, number, number, number][] =>
    [[a, 0, a, 100], [b, 0, b, 100], [0, a, 100, a], [0, b, 100, b]]
  switch (guide) {
    case 'thirds': return grid(p(1 / 3), p(2 / 3))
    case 'golden': return grid(p(1 - PHI), p(PHI))
    case 'diagonals': return [[0, 0, 100, 100], [100, 0, 0, 100]]
    case 'center': return [[50, 0, 50, 100], [0, 50, 100, 50]]
  }
}

export function CompositionImage({ src, alt }: { src: string; alt: string }) {
  const [guide, setGuide] = useState<Guide | ''>('')
  const [ratio, setRatio] = useState(4 / 3)
  return (
    <div className="space-y-2">
      <div className="relative w-full mx-auto overflow-hidden rounded-lg bg-zinc-100" style={{ aspectRatio: ratio, maxHeight: '75vh' }}>
        <Image src={src} alt={alt} fill unoptimized preload className="object-contain"
          onLoad={(e) => { const { naturalWidth: w, naturalHeight: h } = e.currentTarget; if (w && h) setRatio(w / h) }} />
        {guide && (
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden className="pointer-events-none absolute inset-0 h-full w-full">
            {guideLines(guide).map(([x1, y1, x2, y2], i) => (
              <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="white" strokeOpacity={0.85} strokeWidth={0.4} vectorEffect="non-scaling-stroke" style={{ filter: 'drop-shadow(0 0 1px rgba(0,0,0,.8))' }} />
            ))}
          </svg>
        )}
      </div>
      <label className="flex items-center gap-2 text-sm text-zinc-500">
        Composition guide
        <select value={guide} onChange={(e) => setGuide(e.target.value as Guide | '')} className="rounded border border-zinc-300 bg-white px-2 py-1 text-zinc-900">
          <option value="">Off</option>
          {Object.entries(GUIDES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </label>
    </div>
  )
}
