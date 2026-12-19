import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { readSupabaseConfiguration, rejectUnconfiguredSupabaseFetch } from '@/lib/supabase/config'

export async function createServerSupabaseClient() {
  const cookieStore = await cookies()
  const config = readSupabaseConfiguration()

  return createServerClient(config.url, config.anonKey, {
    ...(!config.configured && { global: { fetch: rejectUnconfiguredSupabaseFetch } }),
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (cookiesToSet) => {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options)
          )
        } catch {
          // Read-only context (Server Component) — ignore
        }
      },
    },
  })
}
