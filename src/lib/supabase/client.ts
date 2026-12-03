import { createBrowserClient } from '@supabase/ssr'
import { createClient as createSupabaseClient } from '@supabase/supabase-js'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co'
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key'

export function createClient() {
  return createBrowserClient(url, key)
}

export function createRecoveryClient() {
  const session = new Map<string, string>()
  const verifierKey = 'escapade-recovery-code-verifier'
  return createSupabaseClient(url, key, {
    auth: {
      flowType: 'pkce',
      storageKey: 'escapade-recovery',
      detectSessionInUrl: false,
      autoRefreshToken: false,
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
