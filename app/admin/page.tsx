import AdminPageClient from '@/components/admin/AdminPageClient'

import { requireAdminPage } from '@/lib/admin-auth'

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ clip?: string; timeMs?: string; text?: string }> }) {
  await requireAdminPage()
  const { clip, timeMs, text } = await searchParams
  // Apps like Instagram put the link in the shared text rather than the url field.
  const shared = (typeof clip === 'string' && clip) || (typeof text === 'string' ? /https?:\/\/\S+/.exec(text)?.[0] : undefined)
  return <AdminPageClient clip={shared || undefined} timeMs={Number(timeMs)} />
}
