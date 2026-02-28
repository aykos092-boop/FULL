/**
 * documentService.ts
 *
 * All document operations: upload, list, review, sign, get URL.
 * File upload goes through a Supabase Edge Function (service_role).
 * File download uses the get-signed-url Edge Function.
 */

import { supabase } from '@/integrations/supabase/client'
import type {
  LogisticsDocument,
  Driver,
  Vehicle,
  DocumentSignature,
  DocAuditLog,
  UploadDocumentParams,
  ReviewDocumentParams,
  SignDocumentParams,
  GateCheckResult,
  GateStage,
  STAGE_REQUIREMENTS,
  StageRequirement,
} from '@/types/documents'
import { STAGE_REQUIREMENTS as STAGE_REQS } from '@/types/documents'

// ── SHA-256 hash of a File (browser WebCrypto) ────────────────────────────────
export async function sha256File(file: File): Promise<string> {
  const buf = await file.arrayBuffer()
  const hashBuf = await crypto.subtle.digest('SHA-256', buf)
  return Array.from(new Uint8Array(hashBuf))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('')
}

// ── Upload document ───────────────────────────────────────────────────────────
/**
 * Upload a document file via Supabase Storage (service_role via Edge Function).
 * Falls back to direct anon upload if edge function not configured.
 *
 * Storage path: documents/{order_id|driver_id|vehicle_id}/{category}/{doc_type}/{uuid}.{ext}
 */
export async function uploadDocument(
  params: UploadDocumentParams,
  userId: string,
  sessionToken?: string,
  firebaseToken?: string
): Promise<{ success: boolean; document?: LogisticsDocument; error?: string }> {
  const { file, doc_category, doc_type, order_id, driver_id, vehicle_id, gate_stage } = params

  // Validate file type
  const allowedTypes = [
    'application/pdf', 'image/jpeg', 'image/png', 'image/webp',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ]
  if (!allowedTypes.includes(file.type)) {
    return { success: false, error: 'Недопустимый тип файла. Разрешено: PDF, JPG, PNG, DOCX' }
  }

  // Validate file size (50 MB max)
  if (file.size > 50 * 1024 * 1024) {
    return { success: false, error: 'Файл слишком большой. Максимум 50 МБ' }
  }

  // Compute SHA-256 hash client-side
  const docHash = await sha256File(file)

  // Build storage path
  const entityId = order_id || driver_id || vehicle_id || 'unknown'
  const ext = file.name.split('.').pop() || 'bin'
  const uuid = crypto.randomUUID()
  const filePath = `${entityId}/${doc_category}/${doc_type}/${uuid}.${ext}`

  // Upload to storage via service_role (use Edge Function for security)
  // Encode file as base64 for the edge function
  const arrayBuf = await file.arrayBuffer()
  const base64 = btoa(String.fromCharCode(...new Uint8Array(arrayBuf)))

  const { data: uploadData, error: uploadError } = await supabase.functions.invoke(
    'upload-document',
    {
      body: {
        file_base64: base64,
        file_name: file.name,
        file_size: file.size,
        mime_type: file.type,
        file_path: filePath,
        doc_hash: docHash,
        user_id: userId,
        session_token: sessionToken,
        firebase_token: firebaseToken,
      },
    }
  )

  if (uploadError || !uploadData?.success) {
    // Fallback: try direct anon upload (works if storage policies allow it)
    console.warn('[documentService] Edge function upload failed, trying direct upload')
    const { error: storageError } = await supabase.storage
      .from('documents')
      .upload(filePath, file, { contentType: file.type, upsert: false })

    if (storageError) {
      return { success: false, error: storageError.message || 'Ошибка загрузки файла' }
    }
  }

  // Create DB record
  const { data: docRecord, error: dbError } = await supabase
    .from('logistics_documents')
    .insert({
      order_id: order_id || null,
      driver_id: driver_id || null,
      vehicle_id: vehicle_id || null,
      doc_category,
      doc_type,
      label: null,
      status: 'uploaded',
      file_path: filePath,
      file_name: file.name,
      file_size: file.size,
      mime_type: file.type,
      doc_hash: docHash,
      uploaded_by: userId,
      uploaded_at: new Date().toISOString(),
      is_required: true,
      gate_stage: gate_stage || null,
    })
    .select()
    .single()

  if (dbError) {
    console.error('[documentService] DB insert error:', dbError)
    return { success: false, error: 'Файл загружен, но не удалось сохранить запись в БД' }
  }

  // Audit log
  await supabase.from('doc_audit_logs').insert({
    document_id: docRecord.id,
    actor_id: userId,
    actor_role: 'carrier', // will be overridden by actual role in future
    action: 'upload',
    from_status: 'missing',
    to_status: 'uploaded',
    meta: { file_name: file.name, file_size: file.size, doc_hash: docHash },
  })

  return { success: true, document: docRecord as LogisticsDocument }
}

// ── List documents for an order ───────────────────────────────────────────────
export async function getOrderDocuments(orderId: string): Promise<LogisticsDocument[]> {
  const { data, error } = await supabase
    .from('logistics_documents')
    .select('*')
    .eq('order_id', orderId)
    .order('doc_category')
    .order('doc_type')

  if (error) {
    console.error('[documentService] getOrderDocuments error:', error)
    return []
  }
  return (data || []) as LogisticsDocument[]
}

// ── List documents for a driver ───────────────────────────────────────────────
export async function getDriverDocuments(driverId: string): Promise<LogisticsDocument[]> {
  const { data, error } = await supabase
    .from('logistics_documents')
    .select('*')
    .eq('driver_id', driverId)
    .order('doc_type')

  if (error) {
    console.error('[documentService] getDriverDocuments error:', error)
    return []
  }
  return (data || []) as LogisticsDocument[]
}

// ── List documents for a vehicle ──────────────────────────────────────────────
export async function getVehicleDocuments(vehicleId: string): Promise<LogisticsDocument[]> {
  const { data, error } = await supabase
    .from('logistics_documents')
    .select('*')
    .eq('vehicle_id', vehicleId)
    .order('doc_type')

  if (error) {
    console.error('[documentService] getVehicleDocuments error:', error)
    return []
  }
  return (data || []) as LogisticsDocument[]
}

// ── Admin: list all docs pending review ───────────────────────────────────────
export async function getPendingDocuments(): Promise<LogisticsDocument[]> {
  const { data, error } = await supabase
    .from('logistics_documents')
    .select('*')
    .eq('status', 'uploaded')
    .order('created_at', { ascending: false })

  if (error) {
    console.error('[documentService] getPendingDocuments error:', error)
    return []
  }
  return (data || []) as LogisticsDocument[]
}

// ── Admin: approve or reject a document ───────────────────────────────────────
export async function reviewDocument(
  params: ReviewDocumentParams,
  adminUserId: string
): Promise<{ success: boolean; error?: string }> {
  const { document_id, action, admin_comment } = params
  const newStatus = action === 'approve' ? 'approved' : 'rejected'

  // Get current status for audit
  const { data: current } = await supabase
    .from('logistics_documents')
    .select('status')
    .eq('id', document_id)
    .single()

  const { error } = await supabase
    .from('logistics_documents')
    .update({
      status: newStatus,
      reviewed_by: adminUserId,
      reviewed_at: new Date().toISOString(),
      admin_comment: admin_comment || null,
    })
    .eq('id', document_id)

  if (error) {
    return { success: false, error: error.message }
  }

  // Audit log
  await supabase.from('doc_audit_logs').insert({
    document_id,
    actor_id: adminUserId,
    actor_role: 'admin',
    action,
    from_status: current?.status,
    to_status: newStatus,
    comment: admin_comment,
  })

  return { success: true }
}

// ── Sign document (OTP flow) ───────────────────────────────────────────────────
export async function signDocument(
  params: SignDocumentParams,
  userId: string,
  sessionToken?: string,
  firebaseToken?: string
): Promise<{ success: boolean; message?: string; error?: string; phone_hint?: string; signed_at?: string; doc_hash?: string }> {
  const { data, error } = await supabase.functions.invoke('sign-document', {
    body: {
      ...params,
      user_id: userId,
      session_token: sessionToken,
      firebase_token: firebaseToken,
    },
  })

  if (error) return { success: false, error: error.message }
  if (!data?.success) return { success: false, error: data?.error }

  return {
    success: true,
    message: data.message,
    phone_hint: data.phone_hint,
    signed_at: data.signed_at,
    doc_hash: data.doc_hash,
  }
}

// ── Get signed URL for file viewing ───────────────────────────────────────────
export async function getDocumentSignedUrl(
  documentId: string,
  userId: string,
  sessionToken?: string,
  firebaseToken?: string,
  expiresIn = 3600
): Promise<string | null> {
  const { data, error } = await supabase.functions.invoke('get-signed-url', {
    body: {
      document_id: documentId,
      user_id: userId,
      session_token: sessionToken,
      firebase_token: firebaseToken,
      expires_in: expiresIn,
    },
  })

  if (error || !data?.success) {
    console.error('[documentService] getDocumentSignedUrl error:', error || data?.error)
    return null
  }

  return data.signed_url
}

// ── Get document signatures ───────────────────────────────────────────────────
export async function getDocumentSignatures(documentId: string): Promise<DocumentSignature[]> {
  const { data, error } = await supabase
    .from('document_signatures')
    .select('*')
    .eq('document_id', documentId)
    .order('created_at', { ascending: false })

  if (error) {
    console.error('[documentService] getDocumentSignatures error:', error)
    return []
  }
  return (data || []) as DocumentSignature[]
}

// ── Get audit log for a document ──────────────────────────────────────────────
export async function getDocumentAuditLog(documentId: string): Promise<DocAuditLog[]> {
  const { data, error } = await supabase
    .from('doc_audit_logs')
    .select('*')
    .eq('document_id', documentId)
    .order('created_at', { ascending: false })

  if (error) {
    console.error('[documentService] getDocumentAuditLog error:', error)
    return []
  }
  return (data || []) as DocAuditLog[]
}

// ── Stage gate check ──────────────────────────────────────────────────────────
export function checkStageGate(
  stage: GateStage,
  documents: LogisticsDocument[],
  isInternational = false
): GateCheckResult {
  const requirements: StageRequirement[] = [...STAGE_REQS[stage]]

  // Add international requirements if applicable
  if (isInternational && stage !== 'international') {
    requirements.push(...STAGE_REQS.international)
  }

  const missing: StageRequirement[] = []

  for (const req of requirements) {
    const found = documents.find(
      d =>
        d.doc_category === req.category &&
        d.doc_type === req.doc_type &&
        (d.status === 'approved' || d.status === 'signed')
    )
    if (!found) missing.push(req)
  }

  return {
    stage,
    passed: missing.length === 0,
    missing,
  }
}

// ── Get or create driver profile for a user ───────────────────────────────────
export async function getOrCreateDriver(userId: string, fullName: string): Promise<Driver | null> {
  const { data: existing } = await supabase
    .from('drivers')
    .select('*')
    .eq('user_id', userId)
    .single()

  if (existing) return existing as Driver

  const { data: created, error } = await supabase
    .from('drivers')
    .insert({ user_id: userId, full_name: fullName })
    .select()
    .single()

  if (error) {
    console.error('[documentService] getOrCreateDriver error:', error)
    return null
  }
  return created as Driver
}

// ── Get carrier's vehicles ────────────────────────────────────────────────────
export async function getCarrierVehicles(carrierUserId: string): Promise<Vehicle[]> {
  const { data, error } = await supabase
    .from('vehicles')
    .select('*')
    .eq('carrier_user_id', carrierUserId)
    .eq('is_active', true)

  if (error) {
    console.error('[documentService] getCarrierVehicles error:', error)
    return []
  }
  return (data || []) as Vehicle[]
}
