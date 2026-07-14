'use client'

import { createContext, useContext, useEffect, useState, ReactNode } from 'react'
import { AuthUser, AuthState } from '@/lib/types/auth'
import { authService } from '@/lib/auth-service'
import { useAppStore } from '@/lib/store'

interface AuthContextType extends AuthState {
  signUp: (email: string, password: string, username: string) => Promise<{ hasSession: boolean }>
  signIn: (email: string, password: string) => Promise<void>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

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
        setAuthUser(user.email, (user.user_metadata as any)?.username || (user.user_metadata as any)?.full_name)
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
        setAuthUser(user.email, (user.user_metadata as any)?.username || (user.user_metadata as any)?.full_name)
      } else {
        clearStore()
      }
    })

    return () => {
      mounted = false
      subscription.unsubscribe()
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const signUp = async (email: string, password: string, username: string): Promise<{ hasSession: boolean }> => {
    setState(s => ({ ...s, loading: true, error: null }))
    try {
      const result = await authService.signUp({ email, password, username })
      if (result.hasSession) {
        // Session exists — user is fully authenticated, set them as current user
        setState({ user: result.user, loading: false, error: null })
        if (result.user?.email) setAuthUser(result.user.email, username)
      } else {
        // No session — email confirmation required; don't set user so we show verify-email UI
        setState(s => ({ ...s, loading: false }))
      }
      return { hasSession: result.hasSession }
    } catch (error: any) {
      setState(s => ({ ...s, loading: false, error: error.message }))
      throw error
    }
  }

  const signIn = async (email: string, password: string) => {
    setState(s => ({ ...s, loading: true, error: null }))
    try {
      const user = await authService.signIn({ email, password })
      setState({ user, loading: false, error: null })
    } catch (error: any) {
      setState(s => ({ ...s, loading: false, error: error.message }))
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
