import { NextRequest, NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/admin-auth'
import { db } from '@/lib/db'
import { tips, tipCategories } from '@/lib/db/schema'
import { eq } from 'drizzle-orm'
import { constraintError, listTips, validCategoryIds } from '@/lib/tips'

type Context = { params: Promise<{ id: string }> }

export async function GET(_request: NextRequest, { params }: Context) {
  const { id } = await params
  const [tip] = listTips({ id })
  return tip ? NextResponse.json(tip) : NextResponse.json({ error: 'Not found' }, { status: 404 })
}

export async function PATCH(request: NextRequest, { params }: Context) {
  const denied = await requireAdmin(request)
  if (denied) return denied
  const { id } = await params
  const body = await request.json().catch(() => null)
  const { title, notes, categoryIds } = (body ?? {}) as { title?: string; notes?: string | null; categoryIds?: unknown }
  if (!body || (title !== undefined && (typeof title !== 'string' || !title.trim())) ||
      (notes != null && typeof notes !== 'string') ||
      (categoryIds !== undefined && !validCategoryIds(categoryIds))) {
    return NextResponse.json({ error: 'Invalid tip fields' }, { status: 400 })
  }

  try {
    const found = db.transaction((tx) => {
      if (!tx.select({ id: tips.id }).from(tips).where(eq(tips.id, id)).get()) return false
      if (title !== undefined || notes !== undefined) {
        tx.update(tips).set({ title: title?.trim(), notes }).where(eq(tips.id, id)).run()
      }
      if (categoryIds !== undefined) {
        tx.delete(tipCategories).where(eq(tipCategories.tipId, id)).run()
        if (categoryIds.length) {
          tx.insert(tipCategories).values(categoryIds.map((categoryId) => ({ tipId: id, categoryId }))).run()
        }
      }
      return true
    })
    if (!found) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  } catch (error) {
    if (!constraintError(error)) throw error
    return NextResponse.json({ error: 'Unknown category' }, { status: 400 })
  }
  return NextResponse.json({ ok: true })
}

export async function DELETE(request: NextRequest, { params }: Context) {
  const denied = await requireAdmin(request)
  if (denied) return denied
  const { id } = await params
  const result = db.delete(tips).where(eq(tips.id, id)).run()
  if (!result.changes) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  return NextResponse.json({ ok: true })
}
