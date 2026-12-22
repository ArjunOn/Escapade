'use client'

import { createContext, useContext, useEffect, useState, ReactNode } from 'react'
import type { AuthUser, AuthState } from '@/lib/types/auth'
import { authService } from '@/lib/auth-service'
import { useAppStore } from '@/lib/store'
import { readSavedProfile, toSavedProfile } from '@/lib/saved-profile'

interface AuthContextType extends AuthState {
  signUp: (email: string, password: string, username: string) => Promise<{ hasSession: boolean }>
  signIn: (email: string, password: string) => Promise<void>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

function getDisplayName(user: AuthUser): string | undefined {
  const username: unknown = user.user_metadata?.username
  if (typeof username === 'string' && username.trim()) return username
  const fullName: unknown = user.user_metadata?.full_name
  return typeof fullName === 'string' ? fullName : undefined
}

/** Loads the person's saved details. `fresh` means `user` came from the server, not from a cached session. */
function openAccount(user: AuthUser, fresh = false) {
  const saved = readSavedProfile(user.user_metadata?.escapade)
  useAppStore.getState().setAuthUser(user.id, user.email, getDisplayName(user), saved)
  // Accounts onboarded before details were saved have them only in this browser.
  const local = toSavedProfile(useAppStore.getState())
  if (fresh && !saved && local) void authService.saveProfile(local)
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const setAuthUser = useAppStore((state) => state.setAuthUser)
  const clearStore = useAppStore((state) => state.logout)

  const [state, setState] = useState<AuthState>({
    user: null,
    loading: true,
    error: null,
  })

  useEffect(() => {
    let mounted = true

    authService.getUser().then((user) => {
      if (!mounted) return
      setState({ user, loading: false, error: null })
      if (user?.email) {
        openAccount(user, true)
      } else {
        clearStore()
      }
    }).catch(() => {
      if (!mounted) return
      setState({ user: null, loading: false, error: null })
      clearStore()
    })

    const { data: { subscription } } = authService.onAuthStateChange((user, event) => {
      if (!mounted) return
      // When Supabase email confirmation is ON, it fires SIGNED_UP with no session.
      // Skipping this prevents clearStore() from wiping user state mid-signup.
      if (event === 'SIGNED_UP' && !user) return
      setState({ user, loading: false, error: null })
      if (user?.email) {
        openAccount(user)
      } else {
        clearStore()
      }
    })

    const stopSaving = useAppStore.subscribe((now, before) => {
      if (!now.currentSubject || now.currentSubject !== before.currentSubject) return
      const details = toSavedProfile(now)
      if (details && JSON.stringify(details) !== JSON.stringify(toSavedProfile(before))) void authService.saveProfile(details)
    })

    return () => {
      mounted = false
      stopSaving()
      subscription.unsubscribe()
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const signUp = async (email: string, password: string, username: string): Promise<{ hasSession: boolean }> => {
    // Do NOT set loading:true here — that unmounts children via RouteGuard (spinner),
    // causing the signup form to lose all state when loading returns to false.
    setState(s => ({ ...s, error: null }))
    try {
      const result = await authService.signUp({ email, password, username })
      if (result.hasSession) {
        // Session exists — user is fully authenticated, set them as current user
        setState(s => ({ ...s, user: result.user, error: null }))
        if (result.user?.email) setAuthUser(result.user.id, result.user.email, username)
      }
      // No session (email confirmation required) — leave state unchanged; show verify-email UI
      return { hasSession: result.hasSession }
    } catch (error) {
      setState(s => ({ ...s, error: error instanceof Error ? error.message : "Authentication failed" }))
      throw error
    }
  }

  const signIn = async (email: string, password: string) => {
    // Do NOT set loading:true — same reason as signUp above.
    setState(s => ({ ...s, error: null }))
    try {
      const user = await authService.signIn({ email, password })
      if (user.email) openAccount(user, true)
      setState(s => ({ ...s, user, error: null }))
    } catch (error) {
      setState(s => ({ ...s, error: error instanceof Error ? error.message : "Authentication failed" }))
      throw error
    }
  }

  const signOut = async () => {
    try {
      await authService.signOut()
    } catch { /* always clear locally */ }
    setState({ user: null, loading: false, error: null })
    clearStore()
  }

  return (
    <AuthContext.Provider value={{ ...state, signUp, signIn, signOut }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used within an AuthProvider')
  return context
}
