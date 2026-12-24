import { requireAdmin } from '@/lib/admin-auth'
import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { categories } from '@/lib/db/schema'
import { MAX_CATEGORY_NAME } from '@/lib/tips'
import { createId } from '@paralleldrive/cuid2'

export async function GET() {
  const rows = await db.select().from(categories).orderBy(categories.name)
  return NextResponse.json(rows)
}

export async function POST(request: NextRequest) {
  const denied = await requireAdmin(request)
  if (denied) return denied

  const body = await request.json().catch(() => ({}))
  const { name } = body as { name?: string }

  if (!name || typeof name !== 'string' || !name.trim() || name.trim().length > MAX_CATEGORY_NAME) {
    return NextResponse.json({ error: 'name required' }, { status: 400 })
  }

  const id = createId()
  const inserted = db.insert(categories).values({ id, name: name.trim(), isPreset: false })
    .onConflictDoNothing().run()
  if (!inserted.changes) return NextResponse.json({ error: 'Category already exists' }, { status: 409 })
  return NextResponse.json({ id, name: name.trim(), isPreset: false }, { status: 201 })
}
