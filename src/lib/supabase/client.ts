import { createBrowserClient } from '@supabase/ssr'
import { createClient as createSupabaseClient } from '@supabase/supabase-js'
import { readSupabaseConfiguration, rejectUnconfiguredSupabaseFetch } from '@/lib/supabase/config'

const config = readSupabaseConfiguration()
const disabledOptions = config.configured ? undefined : {
  global: { fetch: rejectUnconfiguredSupabaseFetch },
  auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
}

export function createClient() {
  return createBrowserClient(config.url, config.anonKey, disabledOptions)
}

export function createRecoveryClient() {
  const session = new Map<string, string>()
  const verifierKey = 'escapade-recovery-code-verifier'
  return createSupabaseClient(config.url, config.anonKey, {
    ...(!config.configured && { global: { fetch: rejectUnconfiguredSupabaseFetch } }),
    auth: {
      flowType: 'pkce',
      storageKey: 'escapade-recovery',
      detectSessionInUrl: false,
      autoRefreshToken: false,
      persistSession: config.configured,
      storage: {
        getItem: name => name === verifierKey ? localStorage.getItem(name) : session.get(name) ?? null,
        setItem: (name, value) => {
          if (name === verifierKey) localStorage.setItem(name, value)
          else session.set(name, value)
        },
        removeItem: name => {
          if (name === verifierKey) localStorage.removeItem(name)
          else session.delete(name)
        },
      },
    },
  })
}
