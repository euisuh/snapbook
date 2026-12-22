import Link from 'next/link'
import CategoryFilter from './CategoryFilter'
import TipGrid from './TipGrid'
import type { TipWithCategories } from '@/types/tip'
import type { Category } from '@/lib/db/schema'

interface GalleryProps {
  tips: TipWithCategories[]
  categories: Category[]
  selectedId?: string
  query?: string
  page: number
  hasNext: boolean
}

export default function GalleryClient({ tips, categories, selectedId, query, page, hasNext }: GalleryProps) {
  function galleryUrl(category: string | null | undefined, targetPage = 1) {
    const params = new URLSearchParams()
    if (category) params.set('category', category)
    if (query) params.set('q', query)
    if (targetPage > 1) params.set('page', String(targetPage))
    return params.size ? `/?${params}` : '/'
  }

  return (
    <div className="flex flex-col gap-6">
      <form action="/" className="flex items-center gap-2">
        {selectedId && <input type="hidden" name="category" value={selectedId} />}
        <input
          type="search"
          name="q"
          aria-label="Search tips"
          placeholder="Search tips..."
          defaultValue={query}
          className="w-full max-w-sm rounded-md border border-zinc-200 px-3 py-2 text-sm"
        />
        <button className="rounded-md border border-zinc-200 px-3 py-2 text-sm">Search</button>
      </form>
      <CategoryFilter categories={categories} selectedId={selectedId ?? null} hrefFor={galleryUrl} />
      <a href={selectedId ? `/feed.xml?category=${encodeURIComponent(selectedId)}` : '/feed.xml'}
        className="self-start text-sm underline">
        {selectedId ? 'Subscribe to this category via RSS' : 'Subscribe via RSS'}
      </a>
      {tips.length ? <TipGrid tips={tips} /> : (
        <p className="text-zinc-500 text-sm py-16 text-center">
          {query || selectedId || page > 1 ? 'No tips match your search.' : (
            <>No tips yet. <Link href="/admin" className="underline">Add some →</Link></>
          )}
        </p>
      )}
      {(page > 1 || hasNext) && (
        <nav aria-label="Gallery pages" className="flex gap-4 text-sm">
          {page > 1 && <Link className="underline" href={galleryUrl(selectedId, page - 1)}>Previous</Link>}
          <span>Page {page}</span>
          {hasNext && <Link className="underline" href={galleryUrl(selectedId, page + 1)}>Next</Link>}
        </nav>
      )}
    </div>
  )
}
