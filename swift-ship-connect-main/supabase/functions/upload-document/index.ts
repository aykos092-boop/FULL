/**
 * Edge Function: upload-document
 *
 * Uploads a file to Supabase Storage using service_role (private bucket).
 * The browser sends the file as base64 in JSON body (no multipart needed).
 *
 * Authorization:
 *   - Firebase users: validate via Firebase JWT payload (sub = user_id)
 *   - Telegram users: validate via otp_codes session token
 *
 * Only carriers and admins can upload. Clients have read-only access.
 *
 * Request body: {
 *   file_base64:   string,   // base64-encoded file content
 *   file_name:     string,
 *   file_size:     number,
 *   mime_type:     string,
 *   file_path:     string,   // path in bucket: {entity}/{category}/{type}/{uuid}.ext
 *   doc_hash:      string,   // SHA-256 hex of file content
 *   user_id:       string,
 *   session_token?: string,  // TG users
 *   firebase_token?: string, // Firebase users
 * }
 *
 * Response: { success: true, file_path: string, storage_path: string }
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const BUCKET = 'documents'
const MAX_FILE_SIZE = 50 * 1024 * 1024 // 50 MB
const ALLOWED_MIME_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]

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

/** Validate identity and return user role */
async function validateIdentity(
  supabase: ReturnType<typeof getServiceClient>,
  userId: string,
  sessionToken?: string,
  firebaseToken?: string
): Promise<string | null> {
  if (sessionToken) {
    const { data } = await supabase
      .from('otp_codes')
      .select('user_id')
      .eq('code', sessionToken)
      .eq('type', 'telegram_session')
      .eq('verified', true)
      .gte('expires_at', new Date().toISOString())
      .single()
    if (!data || data.user_id !== userId) return null
  } else if (firebaseToken) {
    try {
      const parts = firebaseToken.split('.')
      const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')))
      if (payload.sub !== userId || payload.exp < Date.now() / 1000) return null
    } catch {
      return null
    }
  } else {
    return null
  }

  const { data: roleRow } = await supabase
    .from('user_roles')
    .select('role')
    .eq('user_id', userId)
    .single()

  return roleRow?.role || null
}

/** Convert base64 to Uint8Array */
function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders })

  const supabase = getServiceClient()

  try {
    const body = await req.json()
    const {
      file_base64,
      file_name,
      file_size,
      mime_type,
      file_path,
      doc_hash,
      user_id,
      session_token,
      firebase_token,
    } = body

    // ── Validate required fields ──────────────────────────────────────────
    if (!file_base64 || !file_name || !mime_type || !file_path || !user_id) {
      return json({ success: false, error: 'Missing required fields' }, 400)
    }

    // ── Validate MIME type ────────────────────────────────────────────────
    if (!ALLOWED_MIME_TYPES.includes(mime_type)) {
      return json({ success: false, error: 'File type not allowed' }, 400)
    }

    // ── Validate file size ────────────────────────────────────────────────
    if (file_size > MAX_FILE_SIZE) {
      return json({ success: false, error: 'File too large (max 50 MB)' }, 400)
    }

    // ── Validate path (prevent directory traversal) ───────────────────────
    if (file_path.includes('..') || file_path.startsWith('/')) {
      return json({ success: false, error: 'Invalid file path' }, 400)
    }

    // ── Validate identity ─────────────────────────────────────────────────
    const role = await validateIdentity(supabase, user_id, session_token, firebase_token)
    if (!role) {
      return json({ success: false, error: 'Unauthorized' }, 401)
    }

    // Only carriers and admins can upload documents
    if (role !== 'carrier' && role !== 'admin') {
      return json({ success: false, error: 'Only carriers and admins can upload documents' }, 403)
    }

    // ── Upload to Storage ─────────────────────────────────────────────────
    const fileBytes = base64ToBytes(file_base64)

    const { data: uploadData, error: uploadError } = await supabase.storage
      .from(BUCKET)
      .upload(file_path, fileBytes, {
        contentType: mime_type,
        upsert: false,  // Don't overwrite existing files (each upload gets unique UUID path)
        duplex: 'half',
      })

    if (uploadError) {
      console.error('Storage upload error:', uploadError)
      return json({ success: false, error: uploadError.message || 'Storage upload failed' }, 500)
    }

    return json({
      success: true,
      file_path: uploadData.path,
      storage_path: `${BUCKET}/${uploadData.path}`,
    })

  } catch (error: any) {
    console.error('upload-document error:', error)
    return json({ success: false, error: 'Internal server error' }, 500)
  }
})
