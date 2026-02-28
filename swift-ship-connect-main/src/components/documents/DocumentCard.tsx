/**
 * DocumentCard — карточка одного документа.
 * Показывает статус, имя файла, дату, комментарий от админа.
 * Кнопки: Загрузить / Просмотреть / Подписать.
 */

import { useState } from 'react'
import { FileText, Upload, Eye, CheckCircle2, XCircle, Clock, AlertTriangle, PenLine, ExternalLink } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import type { LogisticsDocument, DocStatus } from '@/types/documents'
import { DOC_TYPE_LABELS } from '@/types/documents'
import { useDocumentSignedUrl } from '@/hooks/useDocuments'
import { DocumentUploader } from './DocumentUploader'
import { SignatureDialog } from './SignatureDialog'
import { format } from 'date-fns'
import { ru } from 'date-fns/locale'

// ── Status config ─────────────────────────────────────────────────────────────
const STATUS_CONFIG: Record<DocStatus, {
  label: string; variant: 'default' | 'secondary' | 'destructive' | 'outline'; icon: React.ElementType; color: string
}> = {
  missing:  { label: 'Не загружен',  variant: 'outline',     icon: AlertTriangle,  color: 'text-amber-500' },
  uploaded: { label: 'На проверке',  variant: 'secondary',   icon: Clock,          color: 'text-blue-500' },
  approved: { label: 'Одобрен',      variant: 'default',     icon: CheckCircle2,   color: 'text-green-600' },
  rejected: { label: 'Отклонён',     variant: 'destructive', icon: XCircle,        color: 'text-red-500' },
  signed:   { label: 'Подписан',     variant: 'default',     icon: PenLine,        color: 'text-purple-600' },
}

// ── ViewButton: fetches signed URL and opens in new tab ───────────────────────
function ViewButton({ document }: { document: LogisticsDocument }) {
  const { data: url, isLoading, refetch } = useDocumentSignedUrl(
    document.file_path ? document.id : undefined
  )

  const handleView = async () => {
    if (url) {
      window.open(url, '_blank', 'noopener,noreferrer')
    } else {
      const result = await refetch()
      if (result.data) window.open(result.data, '_blank', 'noopener,noreferrer')
    }
  }

  return (
    <Button variant="outline" size="sm" onClick={handleView} disabled={isLoading}>
      <Eye className="h-3.5 w-3.5 mr-1.5" />
      {isLoading ? 'Загрузка...' : 'Просмотр'}
    </Button>
  )
}

// ── Main Component ────────────────────────────────────────────────────────────
interface DocumentCardProps {
  document: LogisticsDocument
  orderId?: string
  driverId?: string
  vehicleId?: string
  /** If true — carrier can upload/sign. If false — read-only for client. */
  canUpload?: boolean
  /** If true — show sign button for approved docs */
  canSign?: boolean
  onUploaded?: () => void
  onSigned?: () => void
}

export function DocumentCard({
  document: doc,
  orderId,
  driverId,
  vehicleId,
  canUpload = false,
  canSign = false,
  onUploaded,
  onSigned,
}: DocumentCardProps) {
  const [uploaderOpen, setUploaderOpen] = useState(false)
  const [signOpen, setSignOpen] = useState(false)

  const cfg = STATUS_CONFIG[doc.status]
  const StatusIcon = cfg.icon
  const label = DOC_TYPE_LABELS[doc.doc_type] ?? doc.doc_type

  const showUpload = canUpload && (doc.status === 'missing' || doc.status === 'rejected')
  const showView   = !!doc.file_path
  const showSign   = canSign && doc.status === 'approved'

  return (
    <Card className={`border transition-colors ${
      doc.status === 'missing'  ? 'border-amber-200 bg-amber-50/30 dark:border-amber-900 dark:bg-amber-950/20' :
      doc.status === 'rejected' ? 'border-red-200 bg-red-50/30 dark:border-red-900 dark:bg-red-950/20' :
      doc.status === 'approved' ? 'border-green-200 bg-green-50/30 dark:border-green-900 dark:bg-green-950/20' :
      doc.status === 'signed'   ? 'border-purple-200 bg-purple-50/30 dark:border-purple-900 dark:bg-purple-950/20' :
      'border-blue-200 bg-blue-50/30 dark:border-blue-900 dark:bg-blue-950/20'
    }`}>
      <CardContent className="p-4">
        <div className="flex items-start justify-between gap-3">
          {/* Left: icon + info */}
          <div className="flex items-start gap-3 min-w-0">
            <div className={`mt-0.5 flex-shrink-0 ${cfg.color}`}>
              <StatusIcon className="h-5 w-5" />
            </div>

            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-medium text-sm text-foreground">{label}</span>
                {doc.is_required && (
                  <span className="text-xs text-muted-foreground">(обязательный)</span>
                )}
              </div>

              <div className="flex items-center gap-2 mt-1 flex-wrap">
                <Badge variant={cfg.variant} className="text-xs h-5">
                  {cfg.label}
                </Badge>

                {doc.file_name && (
                  <span className="text-xs text-muted-foreground truncate max-w-[160px]">
                    <FileText className="inline h-3 w-3 mr-0.5" />
                    {doc.file_name}
                  </span>
                )}

                {doc.uploaded_at && (
                  <span className="text-xs text-muted-foreground">
                    {format(new Date(doc.uploaded_at), 'd MMM yyyy', { locale: ru })}
                  </span>
                )}
              </div>

              {/* Admin comment */}
              {doc.admin_comment && (
                <p className={`text-xs mt-1.5 ${
                  doc.status === 'rejected' ? 'text-red-600 dark:text-red-400' : 'text-muted-foreground'
                }`}>
                  💬 {doc.admin_comment}
                </p>
              )}

              {/* Signed info */}
              {doc.status === 'signed' && doc.signed_at && (
                <p className="text-xs mt-1 text-purple-600 dark:text-purple-400">
                  ✍️ Подписан {format(new Date(doc.signed_at), 'd MMM yyyy HH:mm', { locale: ru })}
                </p>
              )}

              {/* Document expiry warning */}
              {doc.expires_at && new Date(doc.expires_at) < new Date(Date.now() + 30 * 86400000) && (
                <p className="text-xs mt-1 text-amber-600 dark:text-amber-400">
                  ⚠️ Истекает: {format(new Date(doc.expires_at), 'd MMM yyyy', { locale: ru })}
                </p>
              )}
            </div>
          </div>

          {/* Right: action buttons */}
          <div className="flex flex-col gap-1.5 flex-shrink-0">
            {showView   && <ViewButton document={doc} />}
            {showUpload && (
              <Button
                variant={doc.status === 'rejected' ? 'destructive' : 'default'}
                size="sm"
                onClick={() => setUploaderOpen(true)}
              >
                <Upload className="h-3.5 w-3.5 mr-1.5" />
                {doc.status === 'rejected' ? 'Повторно' : 'Загрузить'}
              </Button>
            )}
            {showSign && (
              <TooltipProvider>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button variant="outline" size="sm" onClick={() => setSignOpen(true)}
                      className="border-purple-300 text-purple-700 hover:bg-purple-50 dark:border-purple-700 dark:text-purple-400">
                      <PenLine className="h-3.5 w-3.5 mr-1.5" />
                      Подписать
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>
                    <p>OTP-подпись через Telegram бот</p>
                  </TooltipContent>
                </Tooltip>
              </TooltipProvider>
            )}
          </div>
        </div>
      </CardContent>

      {/* Upload dialog */}
      {uploaderOpen && (
        <DocumentUploader
          open={uploaderOpen}
          onOpenChange={setUploaderOpen}
          doc_type={doc.doc_type}
          doc_category={doc.doc_category}
          order_id={orderId}
          driver_id={driverId}
          vehicle_id={vehicleId}
          gate_stage={doc.gate_stage}
          onSuccess={() => {
            setUploaderOpen(false)
            onUploaded?.()
          }}
        />
      )}

      {/* Signature dialog */}
      {signOpen && (
        <SignatureDialog
          open={signOpen}
          onOpenChange={setSignOpen}
          documentId={doc.id}
          documentLabel={label}
          orderId={orderId}
          driverId={driverId}
          vehicleId={vehicleId}
          onSigned={() => {
            setSignOpen(false)
            onSigned?.()
          }}
        />
      )}
    </Card>
  )
}
