import AdminPageClient from '@/components/admin/AdminPageClient'

import { requireAdminPage } from '@/lib/admin-auth'

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ clip?: string; timeMs?: string }> }) {
  await requireAdminPage()
  const { clip, timeMs } = await searchParams
  return <AdminPageClient clip={typeof clip === 'string' ? clip : undefined} timeMs={Number(timeMs)} />
}
