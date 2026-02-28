/**
 * Edge Function: get-signed-url
 *
 * Returns a temporary signed URL for a private document in Supabase Storage.
 * Authorization is checked server-side based on user role:
 *   - admin: can access all documents
 *   - carrier: can access documents for their own orders/drivers/vehicles
 *   - client: can access documents for orders they created
 *
 * Request body: {
 *   document_id: string,
 *   user_id: string,
 *   session_token?: string,   // TG users
 *   firebase_token?: string,  // Firebase users
 *   expires_in?: number,      // seconds, default 3600 (1 hour), max 86400
 * }
 *
 * Response: { signed_url: string, expires_at: string }
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const DEFAULT_EXPIRY = 3600   // 1 hour
const MAX_EXPIRY = 86400      // 24 hours
const BUCKET = 'documents'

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

/** Validate identity, return user role */
async function resolveIdentity(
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

/** Check if user is authorized to view this document */
async function canAccessDocument(
  supabase: ReturnType<typeof getServiceClient>,
  userId: string,
  role: string,
  document: { order_id: string | null; driver_id: string | null; vehicle_id: string | null }
): Promise<boolean> {
  if (role === 'admin') return true

  if (document.order_id) {
    const { data: order } = await supabase
      .from('orders')
      .select('client_id')
      .eq('id', document.order_id)
      .single()

    if (role === 'client' && order?.client_id === userId) return true

    // Carrier who has a deal for this order
    if (role === 'carrier') {
      const { data: deal } = await supabase
        .from('deals')
        .select('carrier_id')
        .eq('order_id', document.order_id)
        .eq('carrier_id', userId)
        .single()
      if (deal) return true
    }
  }

  if (document.driver_id) {
    const { data: driver } = await supabase
      .from('drivers')
      .select('user_id')
      .eq('id', document.driver_id)
      .single()
    if (driver?.user_id === userId) return true
  }

  if (document.vehicle_id) {
    const { data: vehicle } = await supabase
      .from('vehicles')
      .select('carrier_user_id')
      .eq('id', document.vehicle_id)
      .single()
    if (vehicle?.carrier_user_id === userId) return true
  }

  return false
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders })

  const supabase = getServiceClient()

  try {
    const body = await req.json()
    const {
      document_id,
      user_id,
      session_token,
      firebase_token,
      expires_in = DEFAULT_EXPIRY
    } = body

    if (!document_id || !user_id) {
      return json({ success: false, error: 'document_id and user_id required' }, 400)
    }

    // Validate identity
    const role = await resolveIdentity(supabase, user_id, session_token, firebase_token)
    if (!role) {
      return json({ success: false, error: 'Unauthorized' }, 401)
    }

    // Fetch document
    const { data: doc, error: docError } = await supabase
      .from('logistics_documents')
      .select('id, file_path, order_id, driver_id, vehicle_id, status')
      .eq('id', document_id)
      .single()

    if (docError || !doc) {
      return json({ success: false, error: 'Document not found' }, 404)
    }

    if (!doc.file_path) {
      return json({ success: false, error: 'File not uploaded yet' }, 404)
    }

    // Check authorization
    const authorized = await canAccessDocument(supabase, user_id, role, doc)
    if (!authorized) {
      return json({ success: false, error: 'Access denied' }, 403)
    }

    // Generate signed URL
    const expirySeconds = Math.min(Number(expires_in) || DEFAULT_EXPIRY, MAX_EXPIRY)

    const { data: signedUrl, error: urlError } = await supabase.storage
      .from(BUCKET)
      .createSignedUrl(doc.file_path, expirySeconds)

    if (urlError || !signedUrl) {
      console.error('Signed URL error:', urlError)
      return json({ success: false, error: 'Failed to generate URL' }, 500)
    }

    const expiresAt = new Date(Date.now() + expirySeconds * 1000).toISOString()

    return json({
      success: true,
      signed_url: signedUrl.signedUrl,
      expires_at: expiresAt,
      file_path: doc.file_path,
    })

  } catch (error: any) {
    console.error('get-signed-url error:', error)
    return json({ success: false, error: 'Internal server error' }, 500)
  }
})
