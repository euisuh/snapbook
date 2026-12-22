import { notFound } from 'next/navigation'
import Link from 'next/link'
import FrameReview from '@/components/admin/FrameReview'
import { requireAdminPage } from '@/lib/admin-auth'
import { getIngest } from '@/lib/ingest'

export default async function ReviewPage({
  params, searchParams,
}: {
  params: Promise<{ videoId: string }>
  searchParams: Promise<{ timeMs?: string }>
}) {
  await requireAdminPage()
  const { videoId } = await params
  const data = await getIngest(videoId)
  if (!data) notFound()
  const timeMs = Number((await searchParams).timeMs)
  const initialTimeMs = Number.isSafeInteger(timeMs) && timeMs >= 0 ? timeMs : 0

  return (
    <div className="max-w-5xl mx-auto px-4 py-8">
      <div className="flex items-center gap-4 mb-6">
        <Link href="/admin" className="text-sm text-muted-foreground hover:text-foreground transition-colors">
          ← Admin
        </Link>
        <h1 className="text-xl font-semibold break-all">Review: {data.sourceUrl}</h1>
      </div>
      <FrameReview
        videoId={videoId}
        initialStatus={data.status}
        initialFrames={data.frames}
        initialError={data.errorMsg}
        sourceUrl={data.sourceUrl}
        initialVideoUrl={data.videoUrl}
        initialTimeMs={initialTimeMs}
      />
    </div>
  )
}
