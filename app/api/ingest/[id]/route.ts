import { NextRequest, NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/admin-auth'
import { getIngest } from '@/lib/ingest'

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin(request)
  if (denied) return denied
  const { id } = await params
  const video = await getIngest(id)
  return video ? NextResponse.json(video) : NextResponse.json({ error: 'Not found' }, { status: 404 })
}
