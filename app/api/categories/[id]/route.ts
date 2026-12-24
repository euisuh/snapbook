import { NextRequest, NextResponse } from 'next/server'
import { eq } from 'drizzle-orm'
import { requireAdmin } from '@/lib/admin-auth'
import { db } from '@/lib/db'
import { categories } from '@/lib/db/schema'
import { MAX_CATEGORY_NAME } from '@/lib/tips'

type Context = { params: Promise<{ id: string }> }

export async function PATCH(request: NextRequest, { params }: Context) {
  const denied = await requireAdmin(request)
  if (denied) return denied
  const { id } = await params
  const { name } = ((await request.json().catch(() => null)) ?? {}) as { name?: unknown }
  if (typeof name !== 'string' || !name.trim() || name.trim().length > MAX_CATEGORY_NAME) {
    return NextResponse.json({ error: 'Invalid name' }, { status: 400 })
  }
  try {
    const { changes } = db.update(categories).set({ name: name.trim() }).where(eq(categories.id, id)).run()
    if (!changes) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  } catch (error) {
    // Unique indexes (case-insensitive name) reject a colliding rename.
    if (error instanceof Error && 'code' in error && error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      return NextResponse.json({ error: 'Category already exists' }, { status: 409 })
    }
    throw error
  }
  return NextResponse.json({ id, name: name.trim() })
}

export async function DELETE(request: NextRequest, { params }: Context) {
  const denied = await requireAdmin(request)
  if (denied) return denied
  const { id } = await params
  const category = db.select().from(categories).where(eq(categories.id, id)).get()
  if (!category) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  if (category.isPreset) return NextResponse.json({ error: 'Preset categories cannot be deleted' }, { status: 400 })
  db.delete(categories).where(eq(categories.id, id)).run() // tip_categories rows cascade
  return NextResponse.json({ ok: true })
}
