import Link from 'next/link'
import GalleryClient from '@/components/gallery/GalleryClient'
import { connection } from 'next/server'
import { pageNumber, tipPage } from '@/lib/tips'
import { db } from '@/lib/db'
import { categories as categoryTable } from '@/lib/db/schema'

export default async function Home({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  await connection()
  const params = await searchParams
  const categoryId = typeof params.category === 'string' ? params.category : undefined
  const query = typeof params.q === 'string' ? params.q : undefined
  const page = pageNumber(params.page)
  const { items, hasNext } = tipPage({ categoryId, query, page })
  const categories = db.select().from(categoryTable).orderBy(categoryTable.name).all()

  return (
    <div className="min-h-screen bg-white">
      <header className="border-b border-zinc-200 bg-white sticky top-0 z-10">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 flex items-center justify-between h-14">
          <Link href="/" className="text-lg font-semibold text-zinc-900 tracking-tight">
            Snapbook
          </Link>
          <Link
            href="/admin"
            className="text-sm text-zinc-500 hover:text-zinc-900 transition-colors"
          >
            Admin
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8">
        <GalleryClient tips={items} categories={categories} selectedId={categoryId} query={query} page={page} hasNext={hasNext} />
      </main>
    </div>
  )
}
