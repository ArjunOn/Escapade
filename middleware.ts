import { type NextRequest } from 'next/server'
import { updateSession } from '@/lib/supabase/middleware'

export async function middleware(request: NextRequest) {
  return await updateSession(request)
}

export const config = {
  matcher: [
    /*
     * Match all request paths EXCEPT:
     * - _next/static, _next/image (Next.js internals)
     * - favicon.ico, public assets
     * - login, signup (auth pages)
     * - auth/* (OAuth callback routes — must never be blocked)
     */
    '/((?!_next/static|_next/image|favicon.ico|escapade-sw\\.js|offline\\.html|manifest\\.json|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$|login|signup|auth).*)',
  ],
}
