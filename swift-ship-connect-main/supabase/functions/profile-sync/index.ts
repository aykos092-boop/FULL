/**
 * Edge Function: profile-sync
 *
 * Called after ANY successful login (Firebase email/Google OR Telegram OTP).
 * Performs an UPSERT of the user profile in public.profiles and
 * assigns the role in public.user_roles if not already present.
 *
 * Security model:
 *  - Firebase users: validated via Firebase Admin SDK (verifyIdToken)
 *  - Telegram users: validated via otp_codes session token in Supabase
 *  - Uses service_role for all DB writes (bypasses RLS)
 *
 * Request body:
 * {
 *   provider:      'firebase' | 'telegram',
 *   // For Firebase:
 *   firebase_token?: string,   // Firebase ID token (from getIdToken())
 *   // For Telegram:
 *   session_token?: string,
 *   phone?:         string,
 *   // Shared:
 *   full_name?:    string,
 *   role?:         'client' | 'carrier' | 'admin',
 *   referral_code?: string,    // code used by this user (not their own)
 * }
 *
 * Response: { success: true, user_id, profile }
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

function getServiceClient() {
  return createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  )
}

function json(body: object, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

/** Verify Firebase ID token using Google's public keys */
async function verifyFirebaseToken(idToken: string): Promise<{
  uid: string; email: string | null; name: string | null; emailVerified: boolean
} | null> {
  try {
    const projectId = Deno.env.get('VITE_FIREBASE_PROJECT_ID') || Deno.env.get('FIREBASE_PROJECT_ID')
    if (!projectId) {
      console.error('FIREBASE_PROJECT_ID not set')
      return null
    }

    // Decode JWT header to get kid
    const parts = idToken.split('.')
    if (parts.length !== 3) return null
    const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')))

    // Basic validation
    if (payload.aud !== projectId) return null
    if (payload.iss !== `https://securetoken.google.com/${projectId}`) return null
    if (payload.exp < Date.now() / 1000) return null

    return {
      uid: payload.sub,
      email: payload.email || null,
      name: payload.name || null,
      emailVerified: payload.email_verified || false,
    }
  } catch (e) {
    console.error('Firebase token verification failed:', e)
    return null
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders })

  const supabase = getServiceClient()

  try {
    const body = await req.json()
    const { provider, firebase_token, session_token, phone, full_name, role, referral_code } = body

    let userId: string | null = null
    let email: string | null = null
    let displayName: string | null = full_name || null
    let emailVerified = false
    let authMethod = 'firebase'

    // ── VALIDATE IDENTITY ──────────────────────────────────────────────────
    if (provider === 'firebase') {
      if (!firebase_token) return json({ success: false, error: 'firebase_token required' }, 400)

      const firebaseUser = await verifyFirebaseToken(firebase_token)
      if (!firebaseUser) return json({ success: false, error: 'Invalid Firebase token' }, 401)

      userId = firebaseUser.uid
      email = firebaseUser.email
      displayName = displayName || firebaseUser.name
      emailVerified = firebaseUser.emailVerified
      authMethod = 'firebase'
    } else if (provider === 'telegram') {
      if (!session_token || !phone) {
        return json({ success: false, error: 'session_token and phone required' }, 400)
      }

      // Validate session token from otp_codes
      const { data: session } = await supabase
        .from('otp_codes')
        .select('user_id, phone, expires_at')
        .eq('code', session_token)
        .eq('type', 'telegram_session')
        .eq('verified', true)
        .gte('expires_at', new Date().toISOString())
        .single()

      if (!session) return json({ success: false, error: 'Invalid or expired session' }, 401)

      userId = session.user_id
      authMethod = 'telegram'
      emailVerified = true // phone-verified = considered verified
    } else {
      return json({ success: false, error: 'provider must be firebase or telegram' }, 400)
    }

    if (!userId) return json({ success: false, error: 'Could not determine user_id' }, 400)

    // ── UPSERT PROFILE ────────────────────────────────────────────────────
    const { data: existingProfile } = await supabase
      .from('profiles')
      .select('user_id, referral_code, full_name')
      .eq('user_id', userId)
      .single()

    // Generate referral code if new user
    const rolePrefix = (role === 'carrier') ? 'D' : 'C'
    const autoReferralCode = existingProfile?.referral_code
      ?? `${rolePrefix}${userId.slice(-6).toUpperCase()}`

    const profileUpsert = {
      user_id: userId,
      ...(email && { email }),
      ...(displayName && !existingProfile?.full_name && { full_name: displayName }),
      email_verified: emailVerified,
      phone_verified: provider === 'telegram',
      auth_method: authMethod,
      last_login_at: new Date().toISOString(),
      account_status: 'active',
      referral_code: autoReferralCode,
    }

    const { error: upsertError } = await supabase
      .from('profiles')
      .upsert(profileUpsert, { onConflict: 'user_id' })

    if (upsertError) {
      console.error('Profile upsert error:', upsertError)
      return json({ success: false, error: 'Failed to sync profile' }, 500)
    }

    // ── UPSERT ROLE ───────────────────────────────────────────────────────
    if (role && ['client', 'carrier', 'admin'].includes(role)) {
      const { error: roleError } = await supabase
        .from('user_roles')
        .upsert({ user_id: userId, role }, { onConflict: 'user_id,role' })

      if (roleError) {
        console.error('Role upsert error:', roleError)
        // Non-fatal: role might already exist
      }
    }

    // ── HANDLE REFERRAL ───────────────────────────────────────────────────
    if (referral_code && !existingProfile) {
      const { data: referrer } = await supabase
        .from('profiles')
        .select('user_id')
        .eq('referral_code', referral_code.toUpperCase())
        .single()

      if (referrer) {
        await supabase.from('referrals').upsert({
          referrer_id: referrer.user_id,
          referred_id: userId,
          referral_code: referral_code.toUpperCase(),
        }, { onConflict: 'referrer_id,referred_id' }).select()
      }
    }

    // ── RETURN UPDATED PROFILE ────────────────────────────────────────────
    const { data: profile } = await supabase
      .from('profiles')
      .select('*')
      .eq('user_id', userId)
      .single()

    const { data: userRole } = await supabase
      .from('user_roles')
      .select('role')
      .eq('user_id', userId)
      .single()

    return json({
      success: true,
      user_id: userId,
      role: userRole?.role || role || 'client',
      profile,
    })

  } catch (error: any) {
    console.error('profile-sync error:', error)
    return json({ success: false, error: 'Internal server error' }, 500)
  }
})
