import IngestHistory from '@/components/admin/IngestHistory'
import { requireAdminPage } from '@/lib/admin-auth'

export default async function IngestHistoryPage() {
  await requireAdminPage()
  return <IngestHistory />
}
