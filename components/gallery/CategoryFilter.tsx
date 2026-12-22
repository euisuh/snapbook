import Link from 'next/link'

import type { Category } from '@/lib/db/schema'

interface CategoryFilterProps {
  categories: Category[]
  selectedId: string | null
  hrefFor: (id: string | null) => string
}

export default function CategoryFilter({
  categories,
  selectedId,
  hrefFor,
}: CategoryFilterProps) {
  return (
    <div className="flex flex-wrap gap-2">
      <Link
        href={hrefFor(null)}
        aria-current={selectedId === null ? 'page' : undefined}
        className={`px-4 py-1.5 rounded-full text-sm font-medium transition-colors ${
          selectedId === null
            ? 'bg-zinc-900 text-white'
            : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200'
        }`}
      >
        All
      </Link>
      {categories.map((cat) => (
        <Link
          key={cat.id}
          href={hrefFor(cat.id)}
          aria-current={selectedId === cat.id ? 'page' : undefined}
          className={`px-4 py-1.5 rounded-full text-sm font-medium transition-colors ${
            selectedId === cat.id
              ? 'bg-zinc-900 text-white'
              : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200'
          }`}
        >
          {cat.name}
        </Link>
      ))}
    </div>
  )
}
