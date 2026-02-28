/**
 * DocumentsTab — вкладка "Документы" на странице заказа/сделки.
 *
 * Показывает три группы: Груз / Водитель / Транспорт.
 * Для каждой — полный список обязательных документов с их статусами.
 * Поддерживает проверку gate-stage для блокировки стадий.
 *
 * Props:
 *   orderId   — ID заказа (для cargo-docs)
 *   driverId  — ID записи driver из таблицы drivers (для driver-docs)
 *   vehicleId — ID транспорта (для vehicle-docs)
 *   role      — 'client' | 'carrier' | 'admin'
 *   isInternational — флаг международной перевозки
 */

import { useMemo } from 'react'
import { Package, User, Truck, FileQuestion, RefreshCw } from 'lucide-react'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import {
  useOrderDocuments,
  useDriverDocuments,
  useVehicleDocuments,
  useStageGate,
} from '@/hooks/useDocuments'
import { DocumentCard } from './DocumentCard'
import { StageGateAlert } from './StageGateAlert'
import type { DocCategory, LogisticsDocument, GateStage } from '@/types/documents'
import { STAGE_REQUIREMENTS, CATEGORY_LABELS } from '@/types/documents'

// ── Helper: build "full" document list (existing + placeholders for missing) ──
function buildDocumentList(
  existing: LogisticsDocument[],
  required: Array<{ category: DocCategory; doc_type: string }>,
  context: { orderId?: string; driverId?: string; vehicleId?: string }
): LogisticsDocument[] {
  const result: LogisticsDocument[] = []

  for (const req of required) {
    const found = existing.find(
      d => d.doc_category === req.category && d.doc_type === req.doc_type
    )
    if (found) {
      result.push(found)
    } else {
      // Placeholder for missing doc
      result.push({
        id: `placeholder-${req.category}-${req.doc_type}`,
        doc_category: req.category,
        doc_type: req.doc_type,
        status: 'missing',
        is_required: true,
        order_id:   context.orderId,
        driver_id:  context.driverId,
        vehicle_id: context.vehicleId,
        created_at: '',
        updated_at: '',
      } as LogisticsDocument)
    }
  }

  // Also add any non-required docs that were uploaded (not in required list)
  for (const doc of existing) {
    if (!result.find(r => r.id === doc.id)) {
      result.push(doc)
    }
  }

  return result
}

// ── Category tab ──────────────────────────────────────────────────────────────
function CategorySection({
  category,
  documents,
  orderId,
  driverId,
  vehicleId,
  canUpload,
  canSign,
  onRefresh,
}: {
  category: DocCategory
  documents: LogisticsDocument[]
  orderId?: string
  driverId?: string
  vehicleId?: string
  canUpload: boolean
  canSign: boolean
  onRefresh: () => void
}) {
  const approvedCount = documents.filter(d => d.status === 'approved' || d.status === 'signed').length
  const totalRequired = documents.filter(d => d.is_required).length

  if (documents.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 py-10 text-muted-foreground">
        <FileQuestion className="h-10 w-10" />
        <p className="text-sm">Нет документов для этой категории</p>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-xs text-muted-foreground">
          Одобрено: {approvedCount} / {totalRequired} обязательных
        </p>
        <Button variant="ghost" size="sm" onClick={onRefresh} className="h-7 px-2 text-xs">
          <RefreshCw className="h-3.5 w-3.5 mr-1" /> Обновить
        </Button>
      </div>

      {documents.map((doc) => (
        <DocumentCard
          key={doc.id}
          document={doc}
          orderId={orderId}
          driverId={driverId}
          vehicleId={vehicleId}
          canUpload={canUpload && doc.doc_category === category}
          canSign={canSign}
          onUploaded={onRefresh}
          onSigned={onRefresh}
        />
      ))}
    </div>
  )
}

// ── Main component ────────────────────────────────────────────────────────────
interface DocumentsTabProps {
  orderId?: string
  driverId?: string
  vehicleId?: string
  role: 'client' | 'carrier' | 'admin'
  isInternational?: boolean
  /** Show stage gate check (for carrier view) */
  showGateCheck?: GateStage
}

export function DocumentsTab({
  orderId,
  driverId,
  vehicleId,
  role,
  isInternational = false,
  showGateCheck,
}: DocumentsTabProps) {
  const canUpload = role === 'carrier' || role === 'admin'
  const canSign   = role === 'carrier' || role === 'admin'

  // Data queries
  const orderDocs   = useOrderDocuments(orderId)
  const driverDocs  = useDriverDocuments(driverId)
  const vehicleDocs = useVehicleDocuments(vehicleId)

  const isLoading = orderDocs.isLoading || driverDocs.isLoading || vehicleDocs.isLoading
  const allDocs   = [
    ...(orderDocs.data   || []),
    ...(driverDocs.data  || []),
    ...(vehicleDocs.data || []),
  ]

  // Determine gate stage requirements
  const gateRequirements = useMemo(() => {
    const stage = showGateCheck ?? 'before_accept'
    const base = STAGE_REQUIREMENTS[stage]
    return isInternational ? [...base, ...STAGE_REQUIREMENTS.international] : base
  }, [showGateCheck, isInternational])

  // Build categorized lists with placeholders
  const cargoRequired = gateRequirements.filter(r => r.category === 'cargo')
  const driverRequired = gateRequirements.filter(r => r.category === 'driver')
  const vehicleRequired = gateRequirements.filter(r => r.category === 'vehicle')

  const cargoDocs   = buildDocumentList(orderDocs.data  || [], cargoRequired,  { orderId })
  const driverDocsL = buildDocumentList(driverDocs.data || [], driverRequired, { driverId })
  const vehicleDocsL = buildDocumentList(vehicleDocs.data || [], vehicleRequired, { vehicleId })

  // Gate check
  const gateResult = useStageGate(showGateCheck ?? 'before_accept', allDocs, isInternational)

  // Count missing
  const missingCount = allDocs.filter(d => d.status === 'missing' || d.status === 'rejected').length

  const refresh = () => {
    orderDocs.refetch()
    driverDocs.refetch()
    vehicleDocs.refetch()
  }

  if (isLoading) {
    return (
      <div className="space-y-3 p-4">
        {[...Array(3)].map((_, i) => (
          <Skeleton key={i} className="h-20 w-full rounded-xl" />
        ))}
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {/* Gate check alert */}
      {showGateCheck && (
        <StageGateAlert gateResult={gateResult} />
      )}

      <Tabs defaultValue="cargo">
        <TabsList className="w-full">
          <TabsTrigger value="cargo" className="flex-1 gap-1.5">
            <Package className="h-4 w-4" />
            {CATEGORY_LABELS.cargo}
            {cargoDocs.filter(d => d.status === 'missing' || d.status === 'rejected').length > 0 && (
              <Badge variant="destructive" className="ml-1 h-4 px-1.5 text-xs">
                {cargoDocs.filter(d => d.status === 'missing' || d.status === 'rejected').length}
              </Badge>
            )}
          </TabsTrigger>

          <TabsTrigger value="driver" className="flex-1 gap-1.5">
            <User className="h-4 w-4" />
            {CATEGORY_LABELS.driver}
            {driverDocsL.filter(d => d.status === 'missing' || d.status === 'rejected').length > 0 && (
              <Badge variant="destructive" className="ml-1 h-4 px-1.5 text-xs">
                {driverDocsL.filter(d => d.status === 'missing' || d.status === 'rejected').length}
              </Badge>
            )}
          </TabsTrigger>

          <TabsTrigger value="vehicle" className="flex-1 gap-1.5">
            <Truck className="h-4 w-4" />
            {CATEGORY_LABELS.vehicle}
            {vehicleDocsL.filter(d => d.status === 'missing' || d.status === 'rejected').length > 0 && (
              <Badge variant="destructive" className="ml-1 h-4 px-1.5 text-xs">
                {vehicleDocsL.filter(d => d.status === 'missing' || d.status === 'rejected').length}
              </Badge>
            )}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="cargo" className="mt-4">
          <CategorySection
            category="cargo"
            documents={cargoDocs}
            orderId={orderId}
            canUpload={canUpload}
            canSign={canSign}
            onRefresh={refresh}
          />
        </TabsContent>

        <TabsContent value="driver" className="mt-4">
          <CategorySection
            category="driver"
            documents={driverDocsL}
            driverId={driverId}
            canUpload={canUpload}
            canSign={canSign}
            onRefresh={refresh}
          />
        </TabsContent>

        <TabsContent value="vehicle" className="mt-4">
          <CategorySection
            category="vehicle"
            documents={vehicleDocsL}
            vehicleId={vehicleId}
            canUpload={canUpload}
            canSign={canSign}
            onRefresh={refresh}
          />
        </TabsContent>
      </Tabs>

      {/* International note */}
      {isInternational && (
        <p className="text-xs text-muted-foreground text-center">
          🌍 Заказ помечен как международный — требуется таможенная декларация и сертификат происхождения
        </p>
      )}
    </div>
  )
}
