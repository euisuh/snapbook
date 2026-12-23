'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'

interface IngestedVideo {
  id: string
  sourceUrl: string
  status: 'pending' | 'processing' | 'ready' | 'error'
  errorMsg: string | null
  createdAt: number
}

const STATUS_COLORS = {
  pending: 'secondary',
  processing: 'secondary',
  ready: 'default',
  error: 'destructive',
} as const

export default function IngestHistoryPage() {
  const [videos, setVideos] = useState<IngestedVideo[]>([])
  const [deleting, setDeleting] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let stopped = false
    let timer: ReturnType<typeof setTimeout> | undefined
    let delay = 5000
    // Poll only while a job is running; back off (up to 60s) when requests fail.
    async function fetchVideos() {
      let again = false
      try {
        const res = await fetch('/api/ingest?limit=50')
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const data: IngestedVideo[] = await res.json()
        if (stopped) return
        setVideos(data)
        again = data.some((video) => video.status === 'pending' || video.status === 'processing')
        delay = 5000
      } catch {
        again = true
        delay = Math.min(delay * 2, 60_000)
      }
      if (stopped) return
      setLoading(false)
      if (again) timer = setTimeout(fetchVideos, delay)
    }
    fetchVideos()
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [])

  async function deleteVideo(id: string) {
    if (!window.confirm('Delete this ingest and its downloaded video and frames?')) return
    setDeleting(id)
    try {
      const response = await fetch(`/api/ingest/${id}`, { method: 'DELETE' })
      if (!response.ok) throw new Error((await response.json().catch(() => null))?.error ?? 'Delete failed')
      setVideos((current) => current.filter((video) => video.id !== id))
      toast.success('Ingest deleted')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Delete failed')
    } finally {
      setDeleting(null)
    }
  }

  return (
    <div className="max-w-4xl mx-auto px-4 py-8">
      <div className="flex items-center gap-4 mb-6">
        <Link href="/admin" className="text-sm text-zinc-500 hover:text-zinc-900">← Admin</Link>
        <h1 className="text-xl font-semibold">Ingest History</h1>
      </div>
      {loading ? (
        <p className="text-sm text-zinc-500">Loading...</p>
      ) : videos.length === 0 ? (
        <p className="text-sm text-zinc-500">No videos ingested yet.</p>
      ) : (
        <div className="flex flex-col divide-y divide-zinc-100">
          {videos.map((video) => (
            <div key={video.id} className="flex items-center justify-between py-3 gap-4">
              <div className="flex flex-col gap-1 min-w-0">
                <span className="text-sm text-zinc-900 truncate">{video.sourceUrl}</span>
                <span className="text-xs text-zinc-400">
                  {new Date(video.createdAt).toLocaleString()}
                </span>
              </div>
              <div className="flex items-center gap-3 flex-shrink-0">
                {(video.status === 'ready' || video.status === 'error') &&
                  <Button size="sm" variant="outline" disabled={deleting !== null} onClick={() => deleteVideo(video.id)}>
                    Delete
                  </Button>}
                <Badge variant={STATUS_COLORS[video.status] ?? 'secondary'}>
                  {video.status}
                </Badge>
                {video.status === 'ready' && (
                  <Link
                    href={`/admin/review/${video.id}`}
                    className="text-xs text-zinc-500 hover:text-zinc-900 underline"
                  >
                    Review
                  </Link>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
