/**
 * telegramService.ts
 *
 * Client-side implementation of telegram-login logic.
 * Used as FALLBACK when the telegram-login Edge Function is not deployed.
 * Mirrors the Edge Function logic exactly.
 *
 * OTP flow:
 *   send   → external OTP API + otp_codes INSERT
 *   verify → external OTP API check + profile lookup / create verified token
 *   register → INSERT profile + user_roles + session token
 *   validateSession → otp_codes SELECT
 *   logout  → otp_codes DELETE
 */

import { supabase } from '@/integrations/supabase/client'

const OTP_API_BASE = import.meta.env.VITE_OTP_API_BASE_URL ||
  'https://68bafc6d1e302.myxvest1.ru/checkpassword/api.php'

const SEND_COOLDOWN_SECONDS  = 60
const MAX_VERIFY_ATTEMPTS    = 3
const BLOCK_DURATION_MINUTES = 15
const OTP_TTL_MINUTES        = 3
const SESSION_DAYS           = 30

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

export function normalizePhone(phone: string): string {
  return phone.replace(/\D/g, '')
}

async function callOtpApi(action: 'send' | 'check', phone: string, code?: string): Promise<boolean> {
  try {
    const url = code
      ? `${OTP_API_BASE}?action=${action}&phone=${phone}&code=${code}`
      : `${OTP_API_BASE}?action=${action}&phone=${phone}`
    const res  = await fetch(url)
    const text = await res.text()
    let data: any
    try { data = JSON.parse(text) } catch { data = { raw: text } }
    return (
      data.success === true ||
      data.status  === 'ok'  ||
      data.result  === true  ||
      text.includes('true')  ||
      text.includes('success')
    )
  } catch (err) {
    console.error('[telegramService] OTP API error:', err)
    return false
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// SEND OTP
// ─────────────────────────────────────────────────────────────────────────────
export interface SendResult {
  success: boolean
  error?: string
  cooldown?: number
  retryAfter?: number
}

export async function sendOTP(rawPhone: string): Promise<SendResult> {
  const phone = normalizePhone(rawPhone)
  if (phone.length < 7 || phone.length > 15) {
    return { success: false, error: 'Неверный формат номера телефона' }
  }

  // Check send cooldown
  const { data: lastSend } = await supabase
    .from('otp_codes')
    .select('created_at, attempts')
    .eq('phone', phone)
    .eq('type', 'telegram_login')
    .order('created_at', { ascending: false })
    .limit(1)

  if (lastSend?.[0]) {
    const elapsed = (Date.now() - new Date(lastSend[0].created_at).getTime()) / 1000
    if (elapsed < SEND_COOLDOWN_SECONDS) {
      return {
        success: false,
        error: `Подождите ${Math.ceil(SEND_COOLDOWN_SECONDS - elapsed)} сек. перед повторной отправкой`,
        retryAfter: Math.ceil(SEND_COOLDOWN_SECONDS - elapsed),
      }
    }
    // Check if blocked
    if (lastSend[0].attempts >= MAX_VERIFY_ATTEMPTS) {
      const since = new Date(lastSend[0].created_at).getTime()
      const remaining = BLOCK_DURATION_MINUTES * 60 * 1000 - (Date.now() - since)
      if (remaining > 0) {
        return {
          success: false,
          error: `Номер заблокирован. Попробуйте через ${Math.ceil(remaining / 60000)} мин.`,
        }
      }
    }
  }

  // Call external API
  await callOtpApi('send', phone)

  // Store record
  await supabase.from('otp_codes').insert({
    phone,
    code: '___CLIENT___',
    type: 'telegram_login',
    expires_at: new Date(Date.now() + OTP_TTL_MINUTES * 60 * 1000).toISOString(),
    attempts: 0,
    max_attempts: MAX_VERIFY_ATTEMPTS,
  })

  return { success: true, cooldown: SEND_COOLDOWN_SECONDS }
}

// ─────────────────────────────────────────────────────────────────────────────
// VERIFY OTP
// ─────────────────────────────────────────────────────────────────────────────
export interface VerifyResult {
  success: boolean
  action?: 'login' | 'needs_registration'
  sessionToken?: string
  verifiedToken?: string
  user?: TelegramUser
  error?: string
  blocked?: boolean
  attemptsRemaining?: number
}

export interface TelegramUser {
  id: string
  fullName: string | null
  phone: string
  role: string
  email: string | null
  avatarUrl: string | null
  provider: 'telegram'
}

export async function verifyOTP(rawPhone: string, code: string): Promise<VerifyResult> {
  const phone = normalizePhone(rawPhone)

  // Get latest OTP record
  const { data: otpRows } = await supabase
    .from('otp_codes')
    .select('id, attempts, max_attempts, expires_at')
    .eq('phone', phone)
    .eq('type', 'telegram_login')
    .order('created_at', { ascending: false })
    .limit(1)

  const record = otpRows?.[0]
  if (!record) return { success: false, error: 'Сначала запросите код' }
  if (new Date(record.expires_at) < new Date()) return { success: false, error: 'Код истёк. Запросите новый.' }

  const maxAttempts = record.max_attempts ?? MAX_VERIFY_ATTEMPTS
  if (record.attempts >= maxAttempts) {
    return {
      success: false,
      blocked: true,
      error: `Превышено число попыток. Запросите новый код через ${BLOCK_DURATION_MINUTES} мин.`,
    }
  }

  // Increment attempts BEFORE verifying
  await supabase
    .from('otp_codes')
    .update({ attempts: record.attempts + 1 })
    .eq('id', record.id)

  // Verify with external API
  const isValid = await callOtpApi('check', phone, code)
  if (!isValid) {
    const remaining = maxAttempts - (record.attempts + 1)
    return {
      success: false,
      error: remaining > 0
        ? `Неверный код. Осталось попыток: ${remaining}`
        : `Неверный код. Попытки исчерпаны. Запросите новый код через ${BLOCK_DURATION_MINUTES} мин.`,
      attemptsRemaining: remaining,
      blocked: remaining <= 0,
    }
  }

  // Mark as verified
  await supabase.from('otp_codes').update({ verified: true }).eq('id', record.id)

  // Check if user already exists by phone
  const { data: existingProfile } = await supabase
    .from('profiles')
    .select('user_id, full_name, phone, role, email, avatar_url, account_status')
    .eq('phone', phone)
    .single()

  if (existingProfile) {
    // Existing user → login
    const { data: roleRow } = await supabase
      .from('user_roles')
      .select('role')
      .eq('user_id', existingProfile.user_id)
      .single()

    await supabase.from('profiles').update({
      last_login_at: new Date().toISOString(),
      phone_verified: true,
    }).eq('user_id', existingProfile.user_id)

    const sessionToken = crypto.randomUUID()
    await supabase.from('otp_codes').insert({
      phone,
      code: sessionToken,
      type: 'telegram_session',
      expires_at: new Date(Date.now() + SESSION_DAYS * 86400 * 1000).toISOString(),
      user_id: existingProfile.user_id,
      verified: true,
    })

    return {
      success: true,
      action: 'login',
      sessionToken,
      user: {
        id: existingProfile.user_id,
        fullName: existingProfile.full_name,
        phone: existingProfile.phone ?? phone,
        role: roleRow?.role || existingProfile.role || 'client',
        email: existingProfile.email,
        avatarUrl: existingProfile.avatar_url,
        provider: 'telegram',
      },
    }
  }

  // New user → needs registration
  const verifiedToken = crypto.randomUUID()
  await supabase.from('otp_codes').insert({
    phone,
    code: verifiedToken,
    type: 'telegram_verified_phone',
    expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
    verified: true,
  })

  return { success: true, action: 'needs_registration', verifiedToken, phone }
}

// ─────────────────────────────────────────────────────────────────────────────
// REGISTER
// ─────────────────────────────────────────────────────────────────────────────
export interface RegisterResult {
  success: boolean
  sessionToken?: string
  user?: TelegramUser
  error?: string
}

export async function registerTelegramUser(
  rawPhone: string,
  fullName: string,
  role: 'client' | 'carrier',
): Promise<RegisterResult> {
  const phone = normalizePhone(rawPhone)

  // Check verified phone session
  const { data: verifiedRows } = await supabase
    .from('otp_codes')
    .select('id')
    .eq('phone', phone)
    .eq('type', 'telegram_verified_phone')
    .eq('verified', true)
    .gte('expires_at', new Date().toISOString())
    .order('created_at', { ascending: false })
    .limit(1)

  if (!verifiedRows?.[0]) {
    return { success: false, error: 'Сессия верификации истекла. Запросите код повторно.' }
  }

  // Check if already registered
  const { data: existingByPhone } = await supabase
    .from('profiles')
    .select('user_id')
    .eq('phone', phone)
    .single()

  if (existingByPhone) {
    return { success: false, error: 'Пользователь с этим номером уже зарегистрирован' }
  }

  const userId = `tg_${phone}`
  const referralCode = `${role === 'client' ? 'C' : 'D'}${phone.slice(-6).toUpperCase()}`

  const { error: createErr } = await supabase.from('profiles').insert({
    user_id: userId,
    full_name: fullName.trim(),
    phone,
    phone_verified: true,
    role,
    account_status: 'active',
    auth_method: 'telegram',
    referral_code: referralCode,
  })

  if (createErr) {
    console.error('[telegramService] profile insert error:', createErr)
    return { success: false, error: 'Ошибка создания профиля: ' + createErr.message }
  }

  await supabase.from('user_roles').insert({ user_id: userId, role })

  // Delete verified phone session
  await supabase.from('otp_codes').delete().eq('id', verifiedRows[0].id)

  // Create session
  const sessionToken = crypto.randomUUID()
  await supabase.from('otp_codes').insert({
    phone,
    code: sessionToken,
    type: 'telegram_session',
    expires_at: new Date(Date.now() + SESSION_DAYS * 86400 * 1000).toISOString(),
    user_id: userId,
    verified: true,
  })

  return {
    success: true,
    sessionToken,
    user: {
      id: userId,
      fullName: fullName.trim(),
      phone,
      role,
      email: null,
      avatarUrl: null,
      provider: 'telegram',
    },
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// VALIDATE SESSION (called on page load)
// ─────────────────────────────────────────────────────────────────────────────
export async function validateTelegramSession(
  phone: string,
  sessionToken: string,
): Promise<TelegramUser | null> {
  const { data: session } = await supabase
    .from('otp_codes')
    .select('user_id')
    .eq('code', sessionToken)
    .eq('type', 'telegram_session')
    .eq('verified', true)
    .gte('expires_at', new Date().toISOString())
    .single()

  if (!session?.user_id) return null

  const { data: profile } = await supabase
    .from('profiles')
    .select('user_id, full_name, phone, role, email, avatar_url')
    .eq('user_id', session.user_id)
    .single()

  if (!profile) return null

  const { data: roleRow } = await supabase
    .from('user_roles')
    .select('role')
    .eq('user_id', profile.user_id)
    .single()

  return {
    id: profile.user_id,
    fullName: profile.full_name,
    phone: profile.phone ?? phone,
    role: roleRow?.role || profile.role || 'client',
    email: profile.email,
    avatarUrl: profile.avatar_url,
    provider: 'telegram',
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// LOGOUT
// ─────────────────────────────────────────────────────────────────────────────
export async function logoutTelegramSession(sessionToken: string): Promise<void> {
  await supabase
    .from('otp_codes')
    .delete()
    .eq('code', sessionToken)
    .eq('type', 'telegram_session')
}
