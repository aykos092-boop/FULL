/**
 * DocumentsReviewPanel — панель администратора для проверки документов.
 * Показывает все документы со статусом 'uploaded' (ожидают проверки).
 * Админ может: просмотреть файл, одобрить, отклонить (с комментарием).
 */

import { useState } from 'react'
import { CheckCircle2, XCircle, Eye, MessageSquare, FileText, RefreshCw, Filter } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Textarea } from '@/components/ui/textarea'
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Skeleton } from '@/components/ui/skeleton'
import { usePendingDocuments, useReviewDocument, useDocumentSignedUrl } from '@/hooks/useDocuments'
import type { LogisticsDocument, DocStatus } from '@/types/documents'
import { DOC_TYPE_LABELS, CATEGORY_LABELS } from '@/types/documents'
import { useFirebaseAuth } from '@/contexts/FirebaseAuthContext'
import { toast } from 'sonner'
import { format } from 'date-fns'
import { ru } from 'date-fns/locale'

// ── Status badge ──────────────────────────────────────────────────────────────
const STATUS_VARIANTS: Record<DocStatus, 'default' | 'secondary' | 'destructive' | 'outline'> = {
  missing:  'outline',
  uploaded: 'secondary',
  approved: 'default',
  rejected: 'destructive',
  signed:   'default',
}

const STATUS_LABELS: Record<DocStatus, string> = {
  missing:  'Не загружен',
  uploaded: 'На проверке',
  approved: 'Одобрен',
  rejected: 'Отклонён',
  signed:   'Подписан',
}

// ── View file button ──────────────────────────────────────────────────────────
function AdminViewButton({ document }: { document: LogisticsDocument }) {
  const { data: url, refetch, isLoading } = useDocumentSignedUrl(
    document.file_path ? document.id : undefined
  )

  const handleView = async () => {
    const u = url || (await refetch()).data
    if (u) window.open(u, '_blank', 'noopener,noreferrer')
    else toast.error('Не удалось получить ссылку на файл')
  }

  return (
    <Button variant="outline" size="sm" onClick={handleView} disabled={isLoading || !document.file_path}>
      <Eye className="h-3.5 w-3.5 mr-1.5" />
      Файл
    </Button>
  )
}

// ── Review dialog ─────────────────────────────────────────────────────────────
interface ReviewDialogProps {
  document: LogisticsDocument | null
  action: 'approve' | 'reject' | null
  onConfirm: (comment: string) => void
  onCancel: () => void
  isPending: boolean
}

function ReviewDialog({ document: doc, action, onConfirm, onCancel, isPending }: ReviewDialogProps) {
  const [comment, setComment] = useState('')

  if (!doc || !action) return null
  const label = DOC_TYPE_LABELS[doc.doc_type] ?? doc.doc_type

  return (
    <Dialog open={!!doc} onOpenChange={() => !isPending && onCancel()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {action === 'approve' ? '✅ Одобрить документ' : '❌ Отклонить документ'}
          </DialogTitle>
          <DialogDescription>{label}</DialogDescription>
        </DialogHeader>

        <div className="space-y-3 py-2">
          {action === 'reject' && (
            <div>
              <label className="text-sm font-medium mb-1.5 block">
                Причина отклонения <span className="text-red-500">*</span>
              </label>
              <Textarea
                placeholder="Укажите причину (например: нечёткое фото, истёкший срок...)"
                value={comment}
                onChange={e => setComment(e.target.value)}
                rows={3}
              />
            </div>
          )}

          {action === 'approve' && (
            <div>
              <label className="text-sm font-medium mb-1.5 block">
                Комментарий (необязательно)
              </label>
              <Textarea
                placeholder="Дополнительные заметки..."
                value={comment}
                onChange={e => setComment(e.target.value)}
                rows={2}
              />
            </div>
          )}

          {action === 'reject' && !comment.trim() && (
            <Alert>
              <AlertDescription className="text-xs">
                При отклонении необходимо указать причину — она будет показана пользователю.
              </AlertDescription>
            </Alert>
          )}
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onCancel} disabled={isPending}>Отмена</Button>
          <Button
            onClick={() => onConfirm(comment)}
            disabled={isPending || (action === 'reject' && !comment.trim())}
            variant={action === 'reject' ? 'destructive' : 'default'}
          >
            {isPending ? 'Сохранение...' : action === 'approve' ? 'Одобрить' : 'Отклонить'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ── Document row ──────────────────────────────────────────────────────────────
interface DocRowProps {
  doc: LogisticsDocument
  onApprove: (doc: LogisticsDocument) => void
  onReject: (doc: LogisticsDocument) => void
}

function DocumentRow({ doc, onApprove, onReject }: DocRowProps) {
  const label    = DOC_TYPE_LABELS[doc.doc_type] ?? doc.doc_type
  const catLabel = CATEGORY_LABELS[doc.doc_category]
  const isReviewable = doc.status === 'uploaded'

  return (
    <Card className="overflow-hidden">
      <CardContent className="p-4">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
          {/* Info */}
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <FileText className="h-4 w-4 text-muted-foreground flex-shrink-0" />
              <span className="font-medium text-sm">{label}</span>
              <Badge variant="secondary" className="text-xs">{catLabel}</Badge>
              <Badge variant={STATUS_VARIANTS[doc.status]} className="text-xs">
                {STATUS_LABELS[doc.status]}
              </Badge>
            </div>

            <div className="flex items-center gap-3 text-xs text-muted-foreground flex-wrap">
              {doc.file_name && <span>📎 {doc.file_name}</span>}
              {doc.file_size && <span>{(doc.file_size / 1024).toFixed(0)} КБ</span>}
              {doc.uploaded_by && <span>👤 {doc.uploaded_by.slice(0, 12)}…</span>}
              {doc.uploaded_at && (
                <span>📅 {format(new Date(doc.uploaded_at), 'd MMM yyyy HH:mm', { locale: ru })}</span>
              )}
            </div>

            {/* Linked entity */}
            <div className="text-xs text-muted-foreground">
              {doc.order_id   && <span>Заказ: {doc.order_id.slice(0, 8)}…</span>}
              {doc.driver_id  && <span>Водитель: {doc.driver_id.slice(0, 8)}…</span>}
              {doc.vehicle_id && <span>Авто: {doc.vehicle_id.slice(0, 8)}…</span>}
            </div>

            {doc.admin_comment && (
              <p className="text-xs text-muted-foreground mt-1">
                <MessageSquare className="inline h-3 w-3 mr-0.5" />
                {doc.admin_comment}
              </p>
            )}
          </div>

          {/* Actions */}
          <div className="flex gap-2 flex-shrink-0">
            <AdminViewButton document={doc} />
            {isReviewable && (
              <>
                <Button
                  size="sm"
                  variant="default"
                  className="bg-green-600 hover:bg-green-700"
                  onClick={() => onApprove(doc)}
                >
                  <CheckCircle2 className="h-3.5 w-3.5 mr-1.5" />
                  Одобрить
                </Button>
                <Button
                  size="sm"
                  variant="destructive"
                  onClick={() => onReject(doc)}
                >
                  <XCircle className="h-3.5 w-3.5 mr-1.5" />
                  Отклонить
                </Button>
              </>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

// ── Main panel ────────────────────────────────────────────────────────────────
export function DocumentsReviewPanel() {
  const { user, role } = useFirebaseAuth()

  const [filterStatus, setFilterStatus] = useState<string>('uploaded')
  const [reviewDoc, setReviewDoc] = useState<LogisticsDocument | null>(null)
  const [reviewAction, setReviewAction] = useState<'approve' | 'reject' | null>(null)

  const { data: pending = [], isLoading, refetch } = usePendingDocuments()
  const reviewMutation = useReviewDocument()

  if (role !== 'admin') {
    return (
      <Alert variant="destructive">
        <AlertDescription>Доступ запрещён. Только для администраторов.</AlertDescription>
      </Alert>
    )
  }

  const handleApprove = (doc: LogisticsDocument) => {
    setReviewDoc(doc)
    setReviewAction('approve')
  }

  const handleReject = (doc: LogisticsDocument) => {
    setReviewDoc(doc)
    setReviewAction('reject')
  }

  const handleConfirm = async (comment: string) => {
    if (!reviewDoc || !reviewAction || !user) return

    try {
      await reviewMutation.mutateAsync({
        document_id: reviewDoc.id,
        action: reviewAction,
        admin_comment: comment || undefined,
      })

      toast.success(reviewAction === 'approve' ? 'Документ одобрен' : 'Документ отклонён')
      setReviewDoc(null)
      setReviewAction(null)
      refetch()
    } catch (err: any) {
      toast.error(err.message || 'Ошибка при проверке документа')
    }
  }

  const handleCancel = () => {
    if (reviewMutation.isPending) return
    setReviewDoc(null)
    setReviewAction(null)
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <CardTitle className="flex items-center gap-2">
              <FileText className="h-5 w-5" />
              Проверка документов
              {pending.length > 0 && (
                <Badge variant="destructive" className="ml-1">
                  {pending.length} ожидают
                </Badge>
              )}
            </CardTitle>

            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => refetch()}>
                <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
                Обновить
              </Button>
            </div>
          </div>
        </CardHeader>
      </Card>

      {/* Content */}
      {isLoading ? (
        <div className="space-y-3">
          {[...Array(3)].map((_, i) => (
            <Skeleton key={i} className="h-24 w-full rounded-xl" />
          ))}
        </div>
      ) : pending.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center">
            <CheckCircle2 className="h-10 w-10 text-green-600 mx-auto mb-3" />
            <p className="font-medium text-muted-foreground">Нет документов на проверке</p>
            <p className="text-sm text-muted-foreground">Все загруженные документы проверены</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {pending.map(doc => (
            <DocumentRow
              key={doc.id}
              doc={doc}
              onApprove={handleApprove}
              onReject={handleReject}
            />
          ))}
        </div>
      )}

      {/* Review dialog */}
      <ReviewDialog
        document={reviewDoc}
        action={reviewAction}
        onConfirm={handleConfirm}
        onCancel={handleCancel}
        isPending={reviewMutation.isPending}
      />
    </div>
  )
}
