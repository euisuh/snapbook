'use client'

import { useState, useEffect, useCallback } from 'react'
import Link from 'next/link'
import { Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import AddTipForm from '@/components/admin/AddTipForm'
import CategoryManager from '@/components/admin/CategoryManager'
import type { TipWithCategories } from '@/types/tip'

async function loadTips(page: number) {
  const res = await fetch(`/api/tips?all=1&page=${page}`)
  if (!res.ok) throw new Error('Failed to load tips')
  return { tips: await res.json() as TipWithCategories[], page, hasNext: res.headers.has('Link') }
}

export default function AdminPageClient({ clip, timeMs }: { clip?: string; timeMs: number }) {
  const [editing, setEditing] = useState<TipWithCategories | null>(null)
  const [{ tips, page, hasNext }, setTipPage] = useState<{ tips: TipWithCategories[]; page: number; hasNext: boolean }>({
    tips: [], page: 1, hasNext: false,
  })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [deletingIds, setDeletingIds] = useState<Set<string>>(new Set())

  const fetchTips = useCallback(async (page: number) => {
    setLoading(true)
    setError(null)
    try {
      setTipPage(await loadTips(page))
    } catch {
      setError('Could not load tips.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    // loading is already true and error null on mount
    loadTips(1)
      .then(setTipPage)
      .catch(() => setError('Could not load tips.'))
      .finally(() => setLoading(false))
  }, [])

  async function handleDelete(id: string) {
    setDeletingIds((prev) => new Set(prev).add(id))
    try {
      const res = await fetch(`/api/tips/${id}`, { method: 'DELETE' })
      if (!res.ok) throw new Error('Delete failed')
      await fetchTips(tips.length === 1 && page > 1 ? page - 1 : page)
      toast.success('Tip deleted')
    } catch {
      toast.error('Failed to delete tip')
    } finally {
      setDeletingIds((prev) => {
        const next = new Set(prev)
        next.delete(id)
        return next
      })
    }
  }

  return (
    <div className="min-h-screen bg-white text-foreground">
      <div className="max-w-4xl mx-auto px-6 py-10 flex flex-col gap-10">
        {/* Header */}
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-semibold">Admin</h1>
          <div className="flex items-center gap-4">
            <Link
              href="/admin/ingest"
              className="text-sm text-zinc-500 hover:text-zinc-900 transition-colors"
            >
              Ingest History
            </Link>
            <Link
              href="/"
              className="text-sm text-zinc-500 hover:text-zinc-900 transition-colors"
            >
              ← Gallery
            </Link>
          </div>
        </div>

        {/* Add tip form */}
        <section>
          <h2 className="text-lg font-medium mb-4">{editing ? 'Edit Tip' : 'Add Tip'}</h2>
          {editing
            ? <AddTipForm key={editing.id} tip={editing} onCancel={() => setEditing(null)} onSuccess={() => {
              setEditing(null)
              fetchTips(page)
            }} />
            : <AddTipForm clip={clip} timeMs={timeMs} onSuccess={() => fetchTips(1)} />}

        </section>

        <CategoryManager />

        {/* Recent tips list */}
        <section>
          <h2 className="text-lg font-medium mb-4">Recent Tips</h2>

          {loading && (
            <p className="text-sm text-zinc-500">Loading…</p>
          )}

          {error && (
            <p className="text-sm text-red-600">{error}</p>
          )}

          {!loading && !error && tips.length === 0 && (
            <p className="text-sm text-zinc-500">No tips yet.</p>
          )}

          {!loading && !error && tips.length > 0 && (
            <ul className="flex flex-col divide-y divide-zinc-100 border border-zinc-100 rounded-lg overflow-hidden">
              {tips.map((tip) => (
                <li
                  key={tip.id}
                  className="flex items-center justify-between gap-4 px-4 py-3 bg-white hover:bg-zinc-50 transition-colors"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {tip.thumbPath && <img src={tip.thumbPath} alt="" width={48} height={48} className="size-12 shrink-0 rounded object-cover" />}
                  <span className="text-sm truncate flex-1">{tip.title}</span>
                  {tip.categories?.[0] && <span className="shrink-0 rounded bg-zinc-100 px-2 py-0.5 text-xs">{tip.categories[0].name}</span>}
                  {tip.mediaMissing && <span className="shrink-0 text-xs text-red-600">media missing</span>}
                  <Button variant="outline" size="sm" onClick={() => setEditing(tip)}>Edit</Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`Delete "${tip.title}"`}
                    disabled={editing?.id === tip.id || deletingIds.has(tip.id)}
                    onClick={() => handleDelete(tip.id)}
                    className="shrink-0 text-zinc-400 hover:text-red-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </li>
              ))}
            </ul>
          )}

          {!loading && (page > 1 || hasNext) && (
            <nav aria-label="Tip pages" className="mt-4 flex items-center gap-3 text-sm">
              {page > 1 && <Button variant="outline" size="sm" disabled={deletingIds.size > 0}
                onClick={() => fetchTips(page - 1)}>Previous</Button>}
              <span>Page {page}</span>
              {hasNext && <Button variant="outline" size="sm" disabled={deletingIds.size > 0}
                onClick={() => fetchTips(page + 1)}>Next</Button>}
            </nav>
          )}
        </section>
      </div>
    </div>
  )
}
