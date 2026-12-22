import { createClient, createRecoveryClient } from '@/lib/supabase/client'
import { isSupabaseConfigured } from '@/lib/supabase/config'
import { SignUpData, SignInData, AuthUser } from '@/lib/types/auth'
import type { SavedProfile } from '@/lib/saved-profile'

// Custom error class so callers can branch on error type
export class AuthError extends Error {
  constructor(message: string, public readonly code: string) {
    super(message)
    this.name = 'AuthError'
  }
}

export class AuthService {
  private supabase = createClient()

  private requireConfiguration() {
    if (!isSupabaseConfigured()) {
      throw new AuthError('Authentication is unavailable until Supabase is configured.', 'auth_not_configured')
    }
  }

  async signUp({ email, password, username }: SignUpData): Promise<{ user: AuthUser; hasSession: boolean }> {
    this.requireConfiguration()
    let data: Awaited<ReturnType<typeof this.supabase.auth.signUp>>['data']
    let error: Awaited<ReturnType<typeof this.supabase.auth.signUp>>['error']
    try {
      const res = await this.supabase.auth.signUp({
        email,
        password,
        options: { data: { username, full_name: username } },
      })
      data = res.data
      error = res.error
    } catch {
      // Network-level failure (503, offline, etc.) — SDK throws instead of returning {error}
      throw new AuthError(
        'Unable to reach the server. Please check your connection and try again.',
        'network_error',
      )
    }

    if (error) {
      const msg = error.message?.toLowerCase() || ''

      if (error.status === 429 || msg.includes('rate limit')) {
        throw new AuthError('Too many sign-up attempts. Wait a moment and try again.', 'rate_limit')
      }

      // Email already registered (explicit error)
      if (
        msg.includes('already registered') ||
        msg.includes('already exists') ||
        msg.includes('user already registered')
      ) {
        throw new AuthError(
          'An account with this email already exists. Please sign in instead.',
          'email_exists',
        )
      }

      throw new AuthError(error.message || 'Sign up failed — please try again.', 'signup_error')
    }

    if (!data.user) throw new AuthError('Sign up failed — please try again.', 'signup_error')

    // Supabase silently returns an existing user with no identities instead of erroring.
    // This happens when email confirmation is OFF and the email is already registered.
    if ((data.user.identities?.length ?? 1) === 0) {
      throw new AuthError(
        'An account with this email already exists. Please sign in instead.',
        'email_exists',
      )
    }

    return { user: data.user as AuthUser, hasSession: !!data.session }
  }

  async signIn({ email, password }: SignInData) {
    this.requireConfiguration()
    let data: Awaited<ReturnType<typeof this.supabase.auth.signInWithPassword>>['data']
    let error: Awaited<ReturnType<typeof this.supabase.auth.signInWithPassword>>['error']
    try {
      const res = await this.supabase.auth.signInWithPassword({ email, password })
      data = res.data
      error = res.error
    } catch {
      throw new AuthError(
        'Unable to reach the server. Please check your connection and try again.',
        'network_error',
      )
    }

    if (error) {
      const msg = error.message?.toLowerCase() || ''

      // Supabase returns the same error for wrong password AND unknown email (by design,
      // prevents user enumeration). We show a neutral message and surface a
      // "Forgot password?" option in the UI.
      if (
        msg.includes('invalid login credentials') ||
        msg.includes('invalid credentials') ||
        msg.includes('invalid') ||
        msg.includes('credentials')
      ) {
        throw new AuthError(
          'Incorrect email or password. Please try again.',
          'invalid_credentials',
        )
      }

      if (msg.includes('email not confirmed')) {
        throw new AuthError(
          'Please confirm your email address before signing in. Check your inbox.',
          'email_not_confirmed',
        )
      }

      if (msg.includes('too many requests') || msg.includes('rate limit')) {
        throw new AuthError('Too many attempts — please wait a moment and try again.', 'rate_limit')
      }

      throw new AuthError(error.message || 'Sign in failed — please try again.', 'signin_error')
    }

    if (!data.user) throw new AuthError('Sign in failed — please try again.', 'signin_error')
    return data.user as AuthUser
  }

  async resetPassword(email: string) {
    this.requireConfiguration()
    const { error } = await createRecoveryClient().auth.resetPasswordForEmail(email, {
      redirectTo: `${typeof window !== 'undefined' ? window.location.origin : ''}/reset-password`,
    })
    if (error) throw new AuthError(error.message || 'Failed to send reset email.', 'reset_error')
  }

  // shortcut: a failed save is retried only after the next change, or on the next load if nothing was ever saved
  async saveProfile(savedProfile: SavedProfile) {
    if (!isSupabaseConfigured()) return
    try {
      const { error } = await this.supabase.auth.updateUser({ data: { escapade: savedProfile } })
      if (error) console.warn('Profile details could not be saved to the account.')
    } catch {
      console.warn('Profile details could not be saved to the account.')
    }
  }

  async signOut() {
    if (!isSupabaseConfigured()) {
      await this.supabase.auth.signOut({ scope: 'local' })
      return
    }
    try {
      await this.supabase.auth.signOut()
    } catch {
      await this.supabase.auth.signOut({ scope: 'local' })
    }
  }

  async getUser(): Promise<AuthUser | null> {
    if (!isSupabaseConfigured()) return null
    try {
      const { data, error } = await this.supabase.auth.getUser()
      if (error) {
        const msg = error.message?.toLowerCase() || ''
        if (
          msg.includes('refresh token') ||
          msg.includes('invalid') ||
          msg.includes('not found') ||
          msg.includes('session')
        ) {
          await this.supabase.auth.signOut({ scope: 'local' })
          return null
        }
        return null
      }
      return data.user as AuthUser | null
    } catch {
      return null
    }
  }

  onAuthStateChange(callback: (user: AuthUser | null, event: string) => void) {
    return this.supabase.auth.onAuthStateChange((event, session) => {
      callback(session?.user as AuthUser | null ?? null, event)
    })
  }
}

export const authService = new AuthService()
