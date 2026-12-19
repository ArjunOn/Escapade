import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { isSupabaseConfigured, readSupabaseConfiguration } from '@/lib/supabase/config'

export async function updateSession(request: NextRequest, headers = request.headers) {
  let response = NextResponse.next({ request: { headers } })

  if (!isSupabaseConfigured()) return response

  const config = readSupabaseConfiguration()

  const supabase = createServerClient(config.url, config.anonKey, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (cookiesToSet) => {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
        headers.set('cookie', request.cookies.toString())
        response = NextResponse.next({ request: { headers } })
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options)
        )
      },
    },
  })

  // Silently refresh session — never throw, never block the request
  try {
    await supabase.auth.getUser()
  } catch {
    // Stale token or network issue — just continue unauthenticated
  }

  return response
}
