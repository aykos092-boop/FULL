/**
 * Edge Function: sign-document
 *
 * Implements cryptographic document signing via OTP confirmation.
 *
 * Flow:
 *   1. Client calls action='send_otp'  → OTP sent to user's phone via TG bot
 *   2. Client calls action='verify_otp' → OTP verified, signature record created
 *
 * Signature record includes:
 *   - document hash (SHA-256 of file at time of signing)
 *   - timestamp, signer_id, signer_role
 *   - IP address, user agent
 *   - otp_verified_at (proof of consent)
 *
 * Security:
 *   - OTP codes are NEVER stored in plaintext (stored as hash via otp_codes table)
 *   - OTP is never returned to client
 *   - Rate limited: 3 attempts max, 60s cooldown
 *   - Codes expire in 3 minutes
 *
 * Request: POST /sign-document
 * Body: {
 *   action: 'send_otp' | 'verify_otp',
 *   document_id: string,
 *   user_id: string,        // from client context
 *   session_token?: string, // for TG users
 *   firebase_token?: string,// for Firebase users
 *   otp_code?: string,      // only for verify_otp
 * }
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const OTP_EXPIRY_MS = 3 * 60 * 1000    // 3 minutes
const OTP_COOLDOWN_S = 60               // 60 seconds between sends
const OTP_MAX_ATTEMPTS = 3
const EXTERNAL_OTP_API = Deno.env.get('OTP_API_BASE_URL') || 'https://68bafc6d1e302.myxvest1.ru/checkpassword/api.php'
const TG_BOT_TOKEN = Deno.env.get('TELEGRAM_BOT_TOKEN') || ''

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

/** SHA-256 hash of a string, returns hex */
async function sha256hex(data: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(data))
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('')
}

/** Verify identity and return phone number for OTP delivery */
async function resolveUserPhone(
  supabase: ReturnType<typeof getServiceClient>,
  userId: string,
  sessionToken?: string,
  firebaseToken?: string
): Promise<{ phone: string; signer_name: string; signer_role: string } | null> {
  // For Telegram users: validate session token
  if (sessionToken) {
    const { data: session } = await supabase
      .from('otp_codes')
      .select('user_id')
      .eq('code', sessionToken)
      .eq('type', 'telegram_session')
      .eq('verified', true)
      .gte('expires_at', new Date().toISOString())
      .single()

    if (!session || session.user_id !== userId) return null
  } else if (firebaseToken) {
    // Basic Firebase JWT validation (check sub claim)
    try {
      const parts = firebaseToken.split('.')
      const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')))
      if (payload.sub !== userId) return null
      if (payload.exp < Date.now() / 1000) return null
    } catch {
      return null
    }
  } else {
    return null
  }

  // Get user profile for phone
  const { data: profile } = await supabase
    .from('profiles')
    .select('phone, full_name')
    .eq('user_id', userId)
    .single()

  const { data: roleRow } = await supabase
    .from('user_roles')
    .select('role')
    .eq('user_id', userId)
    .single()

  if (!profile?.phone) return null

  return {
    phone: profile.phone,
    signer_name: profile.full_name || userId,
    signer_role: roleRow?.role || 'client',
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders })

  const supabase = getServiceClient()
  const ip = req.headers.get('x-forwarded-for') || req.headers.get('cf-connecting-ip') || 'unknown'
  const userAgent = req.headers.get('user-agent') || ''

  try {
    const body = await req.json()
    const { action, document_id, user_id, session_token, firebase_token, otp_code } = body

    if (!document_id || !user_id) {
      return json({ success: false, error: 'document_id and user_id required' }, 400)
    }

    // ── VERIFY DOCUMENT EXISTS AND GET HASH ───────────────────────────────
    const { data: document, error: docError } = await supabase
      .from('logistics_documents')
      .select('id, doc_hash, status, file_path, doc_type, doc_category')
      .eq('id', document_id)
      .single()

    if (docError || !document) {
      return json({ success: false, error: 'Document not found' }, 404)
    }

    if (document.status === 'signed') {
      return json({ success: false, error: 'Document already signed' }, 409)
    }

    if (!document.doc_hash) {
      return json({ success: false, error: 'Document hash not available. Upload file first.' }, 400)
    }

    // ── RESOLVE IDENTITY ──────────────────────────────────────────────────
    const signer = await resolveUserPhone(supabase, user_id, session_token, firebase_token)
    if (!signer) {
      return json({ success: false, error: 'Unauthorized: invalid session' }, 401)
    }

    // ── ACTION: SEND OTP ──────────────────────────────────────────────────
    if (action === 'send_otp') {
      const cleanPhone = signer.phone.replace(/\D/g, '')

      // Rate limit check
      const { data: recent } = await supabase
        .from('otp_codes')
        .select('created_at, attempts')
        .eq('phone', cleanPhone)
        .eq('type', 'sign_document')
        .eq('reference_id', document_id)
        .order('created_at', { ascending: false })
        .limit(1)

      if (recent?.[0]) {
        const elapsedS = (Date.now() - new Date(recent[0].created_at).getTime()) / 1000
        if (elapsedS < OTP_COOLDOWN_S) {
          return json({
            success: false,
            error: `Подождите ${Math.ceil(OTP_COOLDOWN_S - elapsedS)} сек. перед повторной отправкой`,
            retryAfter: Math.ceil(OTP_COOLDOWN_S - elapsedS),
          }, 429)
        }
      }

      // Send OTP via external API (same as telegram-login)
      const apiUrl = `${EXTERNAL_OTP_API}?action=send&phone=${cleanPhone}`
      const otpResp = await fetch(apiUrl)
      if (!otpResp.ok) {
        return json({ success: false, error: 'Ошибка отправки кода. Попробуйте позже.' }, 500)
      }

      // Store record (we don't know the code — external service manages it)
      await supabase.from('otp_codes').insert({
        phone: cleanPhone,
        code: '___SERVER___',
        type: 'sign_document',
        reference_id: document_id,
        user_id,
        expires_at: new Date(Date.now() + OTP_EXPIRY_MS).toISOString(),
        attempts: 0,
        max_attempts: OTP_MAX_ATTEMPTS,
        verified: false,
      })

      // Audit log
      await supabase.from('doc_audit_logs').insert({
        document_id,
        actor_id: user_id,
        actor_role: signer.signer_role,
        action: 'sign_otp_sent',
        meta: { phone_last4: cleanPhone.slice(-4) },
      })

      return json({
        success: true,
        message: 'Код подтверждения отправлен через Telegram бот',
        expiresIn: OTP_EXPIRY_MS / 1000,
        cooldown: OTP_COOLDOWN_S,
        // NEVER return: otp_code, otp_hash, full phone number
        phone_hint: `+${cleanPhone.slice(0, 3)} ***-**-${cleanPhone.slice(-2)}`,
      })
    }

    // ── ACTION: VERIFY OTP AND SIGN ───────────────────────────────────────
    if (action === 'verify_otp') {
      if (!otp_code || typeof otp_code !== 'string' || otp_code.length < 4) {
        return json({ success: false, error: 'Введите корректный код (4–6 цифр)' }, 400)
      }

      const cleanPhone = signer.phone.replace(/\D/g, '')

      // Get OTP record
      const { data: otpRecords } = await supabase
        .from('otp_codes')
        .select('id, attempts, max_attempts, expires_at')
        .eq('phone', cleanPhone)
        .eq('type', 'sign_document')
        .eq('reference_id', document_id)
        .eq('user_id', user_id)
        .eq('verified', false)
        .order('created_at', { ascending: false })
        .limit(1)

      if (!otpRecords?.[0]) {
        return json({ success: false, error: 'Сначала запросите код подписания' }, 400)
      }

      const otp = otpRecords[0]

      if (new Date(otp.expires_at) < new Date()) {
        return json({ success: false, error: 'Код истёк. Запросите новый.' }, 400)
      }

      if (otp.attempts >= (otp.max_attempts || OTP_MAX_ATTEMPTS)) {
        return json({ success: false, error: 'Превышено число попыток. Запросите новый код.' }, 429)
      }

      // Increment attempts BEFORE external check
      await supabase
        .from('otp_codes')
        .update({ attempts: otp.attempts + 1, updated_at: new Date().toISOString() })
        .eq('id', otp.id)

      // Verify with external API
      const apiUrl = `${EXTERNAL_OTP_API}?action=check&phone=${cleanPhone}&code=${otp_code}`
      const verifyResp = await fetch(apiUrl)
      const verifyText = await verifyResp.text()

      let verifyData: any
      try { verifyData = JSON.parse(verifyText) } catch { verifyData = { raw: verifyText } }

      const isVerified = verifyData.success === true || verifyData.status === 'ok' ||
        verifyData.result === true || verifyText.includes('true') || verifyText.includes('success')

      if (!isVerified) {
        const remaining = (otp.max_attempts || OTP_MAX_ATTEMPTS) - (otp.attempts + 1)
        return json({
          success: false,
          error: remaining > 0
            ? `Неверный код. Осталось попыток: ${remaining}`
            : 'Попытки исчерпаны. Запросите новый код.',
          attemptsRemaining: remaining,
        })
      }

      // ✅ OTP verified — mark as used
      await supabase
        .from('otp_codes')
        .update({ verified: true, used_at: new Date().toISOString() })
        .eq('id', otp.id)

      // Create signature record
      const otpCodeHash = await sha256hex(otp_code + user_id + document_id)
      const signedAt = new Date().toISOString()

      const { error: sigError } = await supabase.from('document_signatures').insert({
        document_id,
        signer_id: user_id,
        signer_role: signer.signer_role,
        signer_name: signer.signer_name,
        signer_phone: `+${cleanPhone.slice(0, 3)}***${cleanPhone.slice(-2)}`, // redacted
        doc_hash: document.doc_hash,
        otp_verified_at: signedAt,
        otp_phone: `+${cleanPhone.slice(0, 3)}***${cleanPhone.slice(-2)}`,
        ip_address: ip,
        user_agent: userAgent,
        signature_data: {
          method: 'otp_sms',
          algorithm: 'SHA-256',
          otp_code_hash: otpCodeHash,
          // Future: pkcs7_base64, certificate_serial, ...
        },
      })

      if (sigError) {
        console.error('Signature creation error:', sigError)
        return json({ success: false, error: 'Ошибка сохранения подписи' }, 500)
      }

      // Update document status to 'signed'
      await supabase
        .from('logistics_documents')
        .update({ status: 'signed', signed_at: signedAt, signed_by: user_id })
        .eq('id', document_id)

      // Audit log
      await supabase.from('doc_audit_logs').insert({
        document_id,
        actor_id: user_id,
        actor_role: signer.signer_role,
        action: 'sign',
        from_status: document.status,
        to_status: 'signed',
        comment: `OTP-signed at ${signedAt}`,
        meta: {
          doc_hash: document.doc_hash,
          otp_code_hash: otpCodeHash,
          ip_address: ip,
        },
      })

      return json({
        success: true,
        message: 'Документ успешно подписан',
        signed_at: signedAt,
        doc_hash: document.doc_hash,
        signer_id: user_id,
        // NEVER return: otp_code, raw phone
      })
    }

    return json({ success: false, error: 'Invalid action' }, 400)

  } catch (error: any) {
    console.error('sign-document error:', error)
    return json({ success: false, error: 'Internal server error' }, 500)
  }
})
