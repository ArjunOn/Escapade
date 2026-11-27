import { NextResponse, type NextRequest } from 'next/server'
import { updateSession } from '@/lib/supabase/middleware'
import { browserContentPolicy } from '@/lib/browser-content-policy'

export async function middleware(request: NextRequest) {
  const path = request.nextUrl.pathname
  const api = path === '/api' || path.startsWith('/api/')
  const skipRefresh = /^\/(?:login|signup|auth)(?:\/|$)/.test(path)
  if (api) return await updateSession(request)
  const nonce = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))))
  const policy = browserContentPolicy(nonce)
  const headers = new Headers(request.headers)
  headers.set('Content-Security-Policy', policy)
  const response = skipRefresh
    ? NextResponse.next({ request: { headers } })
    : await updateSession(request, headers)
  response.headers.set('Content-Security-Policy', policy)
  if (process.env.NODE_ENV === 'production') response.headers.set('Cache-Control', 'private, no-store')
  return response
}

export const config = {
  matcher: [
    /*
     * Match all request paths EXCEPT:
     * - _next/static, _next/image (Next.js internals)
     * - favicon.ico, public assets
     */
    '/((?!_next/static|_next/image|favicon.ico|escapade-sw\\.js|offline\\.html|manifest\\.json|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}
