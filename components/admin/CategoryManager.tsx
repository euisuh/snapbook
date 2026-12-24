'use client'

import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'

type Category = { id: string; name: string; isPreset: boolean }

export default function CategoryManager() {
  const [cats, setCats] = useState<Category[]>([])
  const [error, setError] = useState<string | null>(null)

  const load = () => fetch('/api/categories').then((r) => r.json()).then((d) => Array.isArray(d) && setCats(d)).catch(() => setError('Could not load categories.'))
  useEffect(() => { load() }, [])

  async function call(id: string, init: RequestInit) {
    const res = await fetch(`/api/categories/${id}`, init)
    if (res.ok) { setError(null); await load() } else {
      setError(((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? 'Request failed')
    }
  }

  function rename(c: Category) {
    const name = window.prompt('New name', c.name)?.trim()
    if (name && name !== c.name) call(c.id, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }) })
  }

  function remove(c: Category) {
    if (window.confirm(`Delete "${c.name}"? Tips keep their other categories.`)) call(c.id, { method: 'DELETE' })
  }

  return (
    <section>
      <h2 className="text-lg font-medium mb-4">Categories</h2>
      {error && <p role="alert" className="text-sm text-red-600 mb-2">{error}</p>}
      <ul className="flex flex-wrap gap-2">
        {cats.map((c) => (
          <li key={c.id} className="flex items-center gap-1 rounded-md border border-zinc-200 pl-3 text-sm">
            {c.name}
            <Button variant="ghost" size="sm" onClick={() => rename(c)} aria-label={`Rename ${c.name}`}>Rename</Button>
            {!c.isPreset && <Button variant="ghost" size="sm" onClick={() => remove(c)} aria-label={`Delete ${c.name}`}>Delete</Button>}
          </li>
        ))}
      </ul>
    </section>
  )
}
