import { ingestSourceRefs, removeMedia, tipMediaRefs } from '@/lib/media/cleanup'
import { mediaRef } from '@/lib/paths'
import { NextRequest, NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/admin-auth'
import { db } from '@/lib/db'
import { ingestedVideos, tips, tipCategories } from '@/lib/db/schema'
import { eq } from 'drizzle-orm'
import { MAX_NOTES, MAX_TITLE, constraintError, listTips, validCategoryIds } from '@/lib/tips'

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
  if (!body || (title !== undefined && (typeof title !== 'string' || !title.trim() || title.length > MAX_TITLE)) ||
      (notes != null && (typeof notes !== 'string' || notes.length > MAX_NOTES)) ||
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
  const tip = db.select().from(tips).where(eq(tips.id, id)).get()
  if (!tip) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const shared = tipMediaRefs(id)
  const sources = ingestSourceRefs()
  db.delete(tips).where(eq(tips.id, id)).run()
  for (const value of new Set([tip.mediaPath, tip.thumbPath])) {
    const ref = value && mediaRef(value)
    if (!ref || shared.has(ref) || sources.has(ref)) continue
    // Scene frames belong to their ingest (review page lists them); DELETE /api/ingest/[id] and the sweep reclaim them.
    const frameOwner = /^\/data\/frames\/([^/]+)\//.exec(ref)?.[1]
    if (frameOwner && db.select({ id: ingestedVideos.id }).from(ingestedVideos).where(eq(ingestedVideos.id, frameOwner)).get()) continue
    try {
      removeMedia(ref)
    } catch {
      try {
        removeMedia(ref)
      } catch (error) {
        console.error('Could not remove deleted tip media', ref, error)
      }
    }
  }
  return NextResponse.json({ ok: true })
}
