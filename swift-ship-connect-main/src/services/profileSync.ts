/**
 * profileSync.ts
 *
 * Client-side helper that calls the `profile-sync` Edge Function
 * after any successful login (Firebase or Telegram).
 *
 * Usage:
 *   // After Firebase login:
 *   await syncProfile({ provider: 'firebase', firebase_token: idToken, role: 'client' })
 *
 *   // After Telegram login:
 *   await syncProfile({ provider: 'telegram', session_token, phone, role: 'carrier' })
 */

import { supabase } from '@/integrations/supabase/client'
import { auth } from '@/lib/firebase'

export type SyncProfileParams =
  | {
      provider: 'firebase'
      firebase_token?: string   // If not provided, will be fetched automatically
      role?: 'client' | 'carrier' | 'admin'
      full_name?: string
      referral_code?: string
    }
  | {
      provider: 'telegram'
      session_token: string
      phone: string
      role?: 'client' | 'carrier' | 'admin'
      full_name?: string
      referral_code?: string
    }

export interface SyncProfileResult {
  success: boolean
  user_id?: string
  role?: string
  error?: string
}

/**
 * Sync user profile with Supabase after login.
 * Safe to call multiple times — uses upsert internally.
 * Falls back to direct Supabase write if Edge Function not deployed.
 */
export async function syncProfile(params: SyncProfileParams): Promise<SyncProfileResult> {
  try {
    let body: Record<string, unknown> = { ...params }
    let userId: string | null = null
    let userEmail: string | null = null
    let userPhone: string | null = null

    // Auto-fetch Firebase ID token if not provided
    if (params.provider === 'firebase' && !('firebase_token' in params && params.firebase_token)) {
      const currentUser = auth.currentUser
      if (!currentUser) {
        return { success: false, error: 'No Firebase user logged in' }
      }
      body.firebase_token = await currentUser.getIdToken()
      userId = currentUser.uid
      userEmail = currentUser.email
    } else if (params.provider === 'telegram') {
      userId = `tg_${params.phone.replace(/\D/g, '')}`
      userPhone = params.phone
    }

    // Try Edge Function first
    const { data, error } = await supabase.functions.invoke('profile-sync', { body })

    if (!error && data?.success) {
      return { success: true, user_id: data.user_id, role: data.role }
    }

    // ─── FALLBACK: direct Supabase upsert (when EF not deployed) ─────────────
    console.warn('[profileSync] EF unavailable, using direct DB upsert')
    if (!userId) {
      return { success: false, error: 'Could not determine user_id for direct sync' }
    }

    const role = params.role || 'client'
    const fullName = params.full_name || null

    // Upsert profile
    const profileData: Record<string, unknown> = {
      user_id: userId,
      auth_method: params.provider,
      account_status: 'active',
      last_login_at: new Date().toISOString(),
    }
    if (fullName) profileData.full_name = fullName
    if (userEmail) profileData.email = userEmail
    if (userPhone) profileData.phone = userPhone.replace(/\D/g, '')

    const { error: profileErr } = await supabase
      .from('profiles')
      .upsert(profileData, { onConflict: 'user_id' })

    if (profileErr) {
      console.error('[profileSync] Direct profile upsert failed:', profileErr)
      return { success: false, error: profileErr.message }
    }

    // Upsert role
    await supabase
      .from('user_roles')
      .upsert({ user_id: userId, role }, { onConflict: 'user_id,role' })

    return { success: true, user_id: userId, role }
  } catch (err: any) {
    console.error('[profileSync] Unexpected error:', err)
    return { success: false, error: err.message || 'Unknown error' }
  }
}

/**
 * Convenience: sync Firebase user profile.
 * Call this in onAuthStateChanged or after signUp/signIn.
 */
export async function syncFirebaseProfile(opts?: {
  role?: 'client' | 'carrier' | 'admin'
  full_name?: string
  referral_code?: string
}): Promise<SyncProfileResult> {
  return syncProfile({ provider: 'firebase', ...opts })
}

/**
 * Convenience: sync Telegram user profile.
 * Call this in loginWithTelegram.
 */
export async function syncTelegramProfile(
  session_token: string,
  phone: string,
  opts?: {
    role?: 'client' | 'carrier' | 'admin'
    full_name?: string
    referral_code?: string
  }
): Promise<SyncProfileResult> {
  return syncProfile({ provider: 'telegram', session_token, phone, ...opts })
}
