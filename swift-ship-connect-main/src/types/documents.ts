/**
 * TypeScript types for the Logistics Documents Module
 */

// ── Enums ─────────────────────────────────────────────────────────────────────

export type DocStatus = 'missing' | 'uploaded' | 'approved' | 'rejected' | 'signed'

export type DocCategory = 'cargo' | 'driver' | 'vehicle'

export type GateStage = 'before_accept' | 'before_departure' | 'international'

// ── Document type catalog ─────────────────────────────────────────────────────

export const DOC_TYPE_LABELS: Record<string, string> = {
  // ── Cargo docs (category='cargo') ────────────────────────────────────
  waybill:                  'Накладная (ТТН)',
  invoice:                  'Счёт-фактура',
  contract:                 'Договор перевозки',
  acceptance_act:           'Акт приёма-передачи',
  bill_of_lading:           'Коносамент (Bill of Lading)',
  packing_list:             'Упаковочный лист',
  commercial_invoice:       'Коммерческий инвойс',
  customs_declaration:      'Таможенная декларация (ГТД)',
  certificate_of_origin:    'Сертификат происхождения',
  insurance_certificate:    'Страховой сертификат груза',
  // ── International cargo docs ──────────────────────────────────────────
  cmr_waybill:              'CMR Накладная (международная автоперевозка)',
  tir_carnet:               'TIR Карнет (транзит через страны TIR)',
  t1_transit:               'Транзитная декларация T1 (ЕС транзит)',
  phytosanitary:            'Фитосанитарный сертификат',
  conformity_certificate:   'Сертификат соответствия (CE/ГОСТ)',
  export_declaration:       'Экспортная декларация',
  import_permit:            'Импортное разрешение',

  // ── Driver docs (category='driver') ──────────────────────────────────
  driver_license:           'Водительское удостоверение',
  passport:                 'Паспорт водителя',
  medical_certificate:      'Медицинская справка',
  tachograph_card:          'Карточка водителя (тахограф)',
  qualification_certificate:'Квалификационный сертификат',
  employment_contract:      'Трудовой договор',

  // ── Vehicle docs (category='vehicle') ────────────────────────────────
  registration:             'Свидетельство о регистрации ТС',
  insurance:                'Страховой полис (ОСАГО/КАСКО)',
  technical_inspection:     'Технический осмотр (ТО)',
  trip_waybill:             'Путевой лист',
  adr_certificate:          'ADR сертификат (опасные грузы)',
  sanitary_passport:        'Санитарный паспорт',
}

export const CATEGORY_LABELS: Record<DocCategory, string> = {
  cargo:   'Груз',
  driver:  'Водитель',
  vehicle: 'Транспортное средство',
}

// Required docs per category (auto-created in DB triggers)
export const REQUIRED_DOCS: Record<DocCategory, string[]> = {
  cargo:   ['waybill', 'invoice', 'contract', 'acceptance_act'],
  driver:  ['driver_license', 'passport', 'medical_certificate', 'tachograph_card', 'employment_contract'],
  vehicle: ['registration', 'insurance', 'technical_inspection', 'trip_waybill'],
}

// International add-ons (required for cross-border shipments)
export const INTERNATIONAL_DOCS: Record<DocCategory, string[]> = {
  cargo:   ['cmr_waybill', 'customs_declaration', 'certificate_of_origin', 'commercial_invoice', 'packing_list', 'export_declaration'],
  driver:  ['qualification_certificate', 'passport'],
  vehicle: ['adr_certificate', 'sanitary_passport'],
}

// ── Stage gate requirements ───────────────────────────────────────────────────

export interface StageRequirement {
  category: DocCategory
  doc_type: string
}

export const STAGE_REQUIREMENTS: Record<GateStage, StageRequirement[]> = {
  before_accept: [
    { category: 'driver',  doc_type: 'driver_license' },
    { category: 'driver',  doc_type: 'passport' },
    { category: 'vehicle', doc_type: 'registration' },
    { category: 'vehicle', doc_type: 'insurance' },
  ],
  before_departure: [
    { category: 'driver',  doc_type: 'driver_license' },
    { category: 'driver',  doc_type: 'passport' },
    { category: 'driver',  doc_type: 'medical_certificate' },
    { category: 'vehicle', doc_type: 'registration' },
    { category: 'vehicle', doc_type: 'insurance' },
    { category: 'vehicle', doc_type: 'technical_inspection' },
    { category: 'cargo',   doc_type: 'waybill' },
    { category: 'cargo',   doc_type: 'invoice' },
    { category: 'cargo',   doc_type: 'contract' },
  ],
  international: [
    { category: 'cargo',   doc_type: 'customs_declaration' },
    { category: 'cargo',   doc_type: 'certificate_of_origin' },
    { category: 'cargo',   doc_type: 'commercial_invoice' },
    { category: 'vehicle', doc_type: 'adr_certificate' },
  ],
}

// ── Database row types ────────────────────────────────────────────────────────

export interface Driver {
  id: string
  user_id: string
  full_name: string
  license_number?: string
  license_expiry?: string
  passport_number?: string
  passport_expiry?: string
  is_verified: boolean
  notes?: string
  created_at: string
  updated_at: string
}

export interface Vehicle {
  id: string
  driver_id?: string
  carrier_user_id: string
  plate_number: string
  model?: string
  year?: number
  vehicle_type?: string
  payload_capacity?: number
  is_active: boolean
  notes?: string
  created_at: string
  updated_at: string
}

export interface LogisticsDocument {
  id: string
  order_id?: string
  driver_id?: string
  vehicle_id?: string
  doc_category: DocCategory
  doc_type: string
  label?: string
  status: DocStatus
  file_path?: string
  file_name?: string
  file_size?: number
  mime_type?: string
  doc_hash?: string
  uploaded_by?: string
  uploaded_at?: string
  reviewed_by?: string
  reviewed_at?: string
  admin_comment?: string
  signed_at?: string
  signed_by?: string
  is_required: boolean
  gate_stage?: GateStage
  expires_at?: string
  doc_number?: string
  issued_date?: string
  expiry_date?: string
  issuing_authority?: string
  notes?: string
  created_at: string
  updated_at: string
}

export interface DocumentSignature {
  id: string
  document_id: string
  signer_id: string
  signer_role: string
  signer_name?: string
  signer_phone?: string
  doc_hash: string
  otp_verified_at: string
  otp_phone?: string
  ip_address?: string
  user_agent?: string
  signature_data?: Record<string, unknown>
  created_at: string
}

export interface DocAuditLog {
  id: string
  document_id?: string
  actor_id: string
  actor_role: string
  action: string
  from_status?: string
  to_status?: string
  comment?: string
  meta?: Record<string, unknown>
  created_at: string
}

// ── UI helper types ────────────────────────────────────────────────────────────

export interface DocumentGroup {
  category: DocCategory
  label: string
  documents: LogisticsDocument[]
}

export interface GateCheckResult {
  stage: GateStage
  passed: boolean
  missing: StageRequirement[]
}

export interface UploadDocumentParams {
  file: File
  doc_category: DocCategory
  doc_type: string
  order_id?: string
  driver_id?: string
  vehicle_id?: string
  gate_stage?: GateStage
}

export interface ReviewDocumentParams {
  document_id: string
  action: 'approve' | 'reject'
  admin_comment?: string
}

export interface SignDocumentParams {
  document_id: string
  action: 'send_otp' | 'verify_otp'
  otp_code?: string
}
