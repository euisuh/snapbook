import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { NextRequest, NextResponse } from 'next/server'
import { AuthConfigError, verifyToken } from '@/lib/auth'

export async function isAdmin(request: NextRequest) {
  const token = request.cookies.get('auth')?.value
  return !!token && await verifyToken(token)
}

export async function requireAdmin(request: NextRequest) {
  try {
    if (await isAdmin(request)) return null
  } catch (error) {
    if (!(error instanceof AuthConfigError)) throw error
    return NextResponse.json({ error: 'Server auth is not configured' }, { status: 500 })
  }
  return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
}

export async function requireAdminPage() {
  const token = (await cookies()).get('auth')?.value
  if (!token || !(await verifyToken(token))) redirect('/admin/login')
}
