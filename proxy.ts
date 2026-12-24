import { NextRequest, NextResponse } from 'next/server'
import { AuthConfigError, verifyToken } from '@/lib/auth'

const MUTATING_METHODS = new Set(['POST', 'PATCH', 'DELETE'])

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl

  // Read-only public demo: no writes, no ingest, regardless of auth.
  if (process.env.DEMO_MODE === '1' && pathname.startsWith('/api/') && !pathname.startsWith('/api/auth') &&
    (request.method !== 'GET' && request.method !== 'HEAD')) {
    return NextResponse.json({ error: 'This is a read-only demo.' }, { status: 403 })
  }

  const isAdminPage = pathname.startsWith('/admin') && !pathname.startsWith('/admin/login')
  const isMutatingApi = pathname.startsWith('/api/ingest') || pathname.startsWith('/api/upload') || (
    MUTATING_METHODS.has(request.method) &&
    (pathname.startsWith('/api/tips') ||
      pathname.startsWith('/api/categories')))

  if (!isAdminPage && !isMutatingApi) return NextResponse.next()

  const token = request.cookies.get('auth')?.value

  try {
    if (token && (await verifyToken(token))) return NextResponse.next()
  } catch (err) {
    if (err instanceof AuthConfigError) {
      console.error(`Auth misconfigured: ${err.message}`)
      return NextResponse.json({ error: `Server auth is not configured: ${err.message}` }, { status: 500 })
    }
    throw err
  }

  if (isAdminPage) {
    const login = new URL('/admin/login', request.url)
    login.searchParams.set('next', pathname + request.nextUrl.search)
    return NextResponse.redirect(login)
  }
  return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
}

export const config = {
  matcher: ['/admin/:path*', '/api/tips/:path*', '/api/ingest/:path*', '/api/categories/:path*', '/api/upload'],
}
