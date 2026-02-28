/**
 * useDocuments.ts
 *
 * React Query hooks for the documents module.
 * All hooks require userId + optional session identifiers for auth.
 */

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useFirebaseAuth } from '@/contexts/FirebaseAuthContext'
import { auth } from '@/lib/firebase'
import {
  getOrderDocuments,
  getDriverDocuments,
  getVehicleDocuments,
  getPendingDocuments,
  uploadDocument,
  reviewDocument,
  signDocument,
  getDocumentSignedUrl,
  getDocumentSignatures,
  getDocumentAuditLog,
  checkStageGate,
} from '@/services/documentService'
import type {
  UploadDocumentParams,
  ReviewDocumentParams,
  SignDocumentParams,
  GateStage,
  LogisticsDocument,
} from '@/types/documents'

// ── Internal: get auth tokens ─────────────────────────────────────────────────
function useAuthTokens() {
  const { user, isTelegramUser } = useFirebaseAuth()

  const getTokens = async (): Promise<{
    userId: string
    sessionToken?: string
    firebaseToken?: string
  }> => {
    if (!user) throw new Error('Not authenticated')

    if (isTelegramUser) {
      const session = localStorage.getItem('telegram_session')
      const parsed = session ? JSON.parse(session) : null
      return {
        userId: user.uid,
        sessionToken: parsed?.sessionToken,
      }
    } else {
      const fbUser = auth.currentUser
      const token = fbUser ? await fbUser.getIdToken() : undefined
      return { userId: user.uid, firebaseToken: token }
    }
  }

  return { user, getTokens }
}

// ── Query keys ────────────────────────────────────────────────────────────────
export const DOCUMENT_KEYS = {
  orderDocs:   (orderId: string)    => ['documents', 'order', orderId] as const,
  driverDocs:  (driverId: string)   => ['documents', 'driver', driverId] as const,
  vehicleDocs: (vehicleId: string)  => ['documents', 'vehicle', vehicleId] as const,
  pending:     ()                   => ['documents', 'pending'] as const,
  signatures:  (documentId: string) => ['documents', 'signatures', documentId] as const,
  auditLog:    (documentId: string) => ['documents', 'audit', documentId] as const,
}

// ── useOrderDocuments ─────────────────────────────────────────────────────────
export function useOrderDocuments(orderId: string | undefined) {
  return useQuery({
    queryKey: DOCUMENT_KEYS.orderDocs(orderId ?? ''),
    queryFn:  () => getOrderDocuments(orderId!),
    enabled:  !!orderId,
    staleTime: 30_000,
  })
}

// ── useDriverDocuments ────────────────────────────────────────────────────────
export function useDriverDocuments(driverId: string | undefined) {
  return useQuery({
    queryKey: DOCUMENT_KEYS.driverDocs(driverId ?? ''),
    queryFn:  () => getDriverDocuments(driverId!),
    enabled:  !!driverId,
    staleTime: 30_000,
  })
}

// ── useVehicleDocuments ───────────────────────────────────────────────────────
export function useVehicleDocuments(vehicleId: string | undefined) {
  return useQuery({
    queryKey: DOCUMENT_KEYS.vehicleDocs(vehicleId ?? ''),
    queryFn:  () => getVehicleDocuments(vehicleId!),
    enabled:  !!vehicleId,
    staleTime: 30_000,
  })
}

// ── usePendingDocuments (admin) ───────────────────────────────────────────────
export function usePendingDocuments() {
  return useQuery({
    queryKey: DOCUMENT_KEYS.pending(),
    queryFn:  getPendingDocuments,
    staleTime: 10_000,
    refetchInterval: 30_000,  // poll every 30s for admin panel
  })
}

// ── useDocumentSignatures ─────────────────────────────────────────────────────
export function useDocumentSignatures(documentId: string | undefined) {
  return useQuery({
    queryKey: DOCUMENT_KEYS.signatures(documentId ?? ''),
    queryFn:  () => getDocumentSignatures(documentId!),
    enabled:  !!documentId,
  })
}

// ── useDocumentAuditLog ───────────────────────────────────────────────────────
export function useDocumentAuditLog(documentId: string | undefined) {
  return useQuery({
    queryKey: DOCUMENT_KEYS.auditLog(documentId ?? ''),
    queryFn:  () => getDocumentAuditLog(documentId!),
    enabled:  !!documentId,
  })
}

// ── useUploadDocument ─────────────────────────────────────────────────────────
export function useUploadDocument() {
  const qc = useQueryClient()
  const { getTokens } = useAuthTokens()

  return useMutation({
    mutationFn: async (params: UploadDocumentParams) => {
      const { userId, sessionToken, firebaseToken } = await getTokens()
      const result = await uploadDocument(params, userId, sessionToken, firebaseToken)
      if (!result.success) throw new Error(result.error)
      return result.document!
    },
    onSuccess: (doc) => {
      // Invalidate relevant queries
      if (doc.order_id)   qc.invalidateQueries({ queryKey: DOCUMENT_KEYS.orderDocs(doc.order_id) })
      if (doc.driver_id)  qc.invalidateQueries({ queryKey: DOCUMENT_KEYS.driverDocs(doc.driver_id) })
      if (doc.vehicle_id) qc.invalidateQueries({ queryKey: DOCUMENT_KEYS.vehicleDocs(doc.vehicle_id) })
      qc.invalidateQueries({ queryKey: DOCUMENT_KEYS.pending() })
    },
  })
}

// ── useReviewDocument (admin) ─────────────────────────────────────────────────
export function useReviewDocument() {
  const qc = useQueryClient()
  const { user } = useFirebaseAuth()

  return useMutation({
    mutationFn: async (params: ReviewDocumentParams) => {
      if (!user) throw new Error('Not authenticated')
      const result = await reviewDocument(params, user.uid)
      if (!result.success) throw new Error(result.error)
      return result
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: DOCUMENT_KEYS.pending() })
    },
  })
}

// ── useSignDocument ───────────────────────────────────────────────────────────
export function useSignDocument() {
  const qc = useQueryClient()
  const { getTokens } = useAuthTokens()

  return useMutation({
    mutationFn: async ({
      params,
      orderId,
      driverId,
      vehicleId,
    }: {
      params: SignDocumentParams
      orderId?: string
      driverId?: string
      vehicleId?: string
    }) => {
      const { userId, sessionToken, firebaseToken } = await getTokens()
      const result = await signDocument(params, userId, sessionToken, firebaseToken)
      if (!result.success) throw new Error(result.error)
      return result
    },
    onSuccess: (_data, variables) => {
      if (variables.orderId)   qc.invalidateQueries({ queryKey: DOCUMENT_KEYS.orderDocs(variables.orderId) })
      if (variables.driverId)  qc.invalidateQueries({ queryKey: DOCUMENT_KEYS.driverDocs(variables.driverId) })
      if (variables.vehicleId) qc.invalidateQueries({ queryKey: DOCUMENT_KEYS.vehicleDocs(variables.vehicleId) })
      if (variables.params.document_id) {
        qc.invalidateQueries({ queryKey: DOCUMENT_KEYS.signatures(variables.params.document_id) })
      }
    },
  })
}

// ── useDocumentSignedUrl ──────────────────────────────────────────────────────
export function useDocumentSignedUrl(documentId: string | undefined) {
  const { getTokens } = useAuthTokens()

  return useQuery({
    queryKey: ['documents', 'signed-url', documentId],
    queryFn: async () => {
      const { userId, sessionToken, firebaseToken } = await getTokens()
      const url = await getDocumentSignedUrl(documentId!, userId, sessionToken, firebaseToken)
      if (!url) throw new Error('Failed to get URL')
      return url
    },
    enabled: !!documentId,
    staleTime: 50 * 60 * 1000,  // 50 min (URL expires in 60 min)
    gcTime: 55 * 60 * 1000,
  })
}

// ── useStageGate ──────────────────────────────────────────────────────────────
export function useStageGate(
  stage: GateStage,
  documents: LogisticsDocument[],
  isInternational = false
) {
  return checkStageGate(stage, documents, isInternational)
}
