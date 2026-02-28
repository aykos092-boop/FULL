/**
 * DocumentUploader — диалог загрузки файла документа.
 * Drag & drop + file picker. Показывает прогресс и ошибки.
 */

import { useState, useCallback } from 'react'
import { Upload, FileText, X, AlertTriangle } from 'lucide-react'
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { useUploadDocument } from '@/hooks/useDocuments'
import { DOC_TYPE_LABELS, CATEGORY_LABELS } from '@/types/documents'
import type { DocCategory, GateStage } from '@/types/documents'
import { toast } from 'sonner'

interface DocumentUploaderProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  doc_type: string
  doc_category: DocCategory
  order_id?: string
  driver_id?: string
  vehicle_id?: string
  gate_stage?: GateStage
  onSuccess?: () => void
}

const ALLOWED_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
const ALLOWED_EXTENSIONS = ['.pdf', '.jpg', '.jpeg', '.png', '.webp']
const MAX_SIZE_MB = 50

export function DocumentUploader({
  open,
  onOpenChange,
  doc_type,
  doc_category,
  order_id,
  driver_id,
  vehicle_id,
  gate_stage,
  onSuccess,
}: DocumentUploaderProps) {
  const [file, setFile] = useState<File | null>(null)
  const [isDragging, setIsDragging] = useState(false)
  const [uploadProgress, setUploadProgress] = useState(0)
  const [fileError, setFileError] = useState<string | null>(null)

  const upload = useUploadDocument()

  const validateFile = (f: File): string | null => {
    if (!ALLOWED_TYPES.includes(f.type)) {
      return `Недопустимый тип. Разрешено: ${ALLOWED_EXTENSIONS.join(', ')}`
    }
    if (f.size > MAX_SIZE_MB * 1024 * 1024) {
      return `Файл слишком большой. Максимум ${MAX_SIZE_MB} МБ`
    }
    return null
  }

  const handleFile = (f: File) => {
    const err = validateFile(f)
    if (err) { setFileError(err); setFile(null); return }
    setFileError(null)
    setFile(f)
  }

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    setIsDragging(false)
    const dropped = e.dataTransfer.files[0]
    if (dropped) handleFile(dropped)
  }, [])

  const handleDragOver = (e: React.DragEvent) => { e.preventDefault(); setIsDragging(true) }
  const handleDragLeave = () => setIsDragging(false)

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]
    if (f) handleFile(f)
  }

  const handleUpload = async () => {
    if (!file) return

    // Simulate progress (actual upload doesn't provide progress events)
    const progressInterval = setInterval(() => {
      setUploadProgress(p => Math.min(p + 10, 85))
    }, 200)

    try {
      await upload.mutateAsync({
        file,
        doc_category,
        doc_type,
        order_id,
        driver_id,
        vehicle_id,
        gate_stage,
      })

      clearInterval(progressInterval)
      setUploadProgress(100)

      toast.success('Документ загружен и отправлен на проверку')
      setTimeout(() => {
        setFile(null)
        setUploadProgress(0)
        onSuccess?.()
      }, 500)
    } catch (err: any) {
      clearInterval(progressInterval)
      setUploadProgress(0)
      toast.error(err.message || 'Ошибка загрузки файла')
    }
  }

  const handleClose = () => {
    if (upload.isPending) return
    setFile(null)
    setFileError(null)
    setUploadProgress(0)
    onOpenChange(false)
  }

  const docLabel = DOC_TYPE_LABELS[doc_type] ?? doc_type
  const categoryLabel = CATEGORY_LABELS[doc_category]
  const fileSizeMB = file ? (file.size / 1024 / 1024).toFixed(2) : '0'

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Загрузить документ</DialogTitle>
          <DialogDescription>
            <span className="text-muted-foreground text-xs">{categoryLabel} → </span>
            <span className="font-medium text-foreground">{docLabel}</span>
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {/* Drop zone */}
          <div
            onDrop={handleDrop}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            className={`relative border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition-colors ${
              isDragging
                ? 'border-primary bg-primary/5'
                : file
                ? 'border-green-500 bg-green-50/30 dark:bg-green-950/20'
                : 'border-muted-foreground/25 hover:border-primary/50 hover:bg-muted/30'
            }`}
            onClick={() => document.getElementById('doc-file-input')?.click()}
          >
            <input
              id="doc-file-input"
              type="file"
              accept={ALLOWED_EXTENSIONS.join(',')}
              className="hidden"
              onChange={handleInputChange}
            />

            {file ? (
              <div className="flex flex-col items-center gap-2">
                <FileText className="h-10 w-10 text-green-600" />
                <div>
                  <p className="font-medium text-sm text-foreground">{file.name}</p>
                  <p className="text-xs text-muted-foreground">{fileSizeMB} МБ</p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={(e) => { e.stopPropagation(); setFile(null) }}
                  className="text-muted-foreground"
                >
                  <X className="h-3.5 w-3.5 mr-1" /> Убрать
                </Button>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-2">
                <Upload className={`h-10 w-10 ${isDragging ? 'text-primary' : 'text-muted-foreground'}`} />
                <div>
                  <p className="font-medium text-sm">
                    {isDragging ? 'Отпустите файл' : 'Перетащите файл или нажмите'}
                  </p>
                  <p className="text-xs text-muted-foreground mt-1">
                    PDF, JPG, PNG, WEBP — до {MAX_SIZE_MB} МБ
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* File error */}
          {fileError && (
            <Alert variant="destructive">
              <AlertTriangle className="h-4 w-4" />
              <AlertDescription>{fileError}</AlertDescription>
            </Alert>
          )}

          {/* Upload progress */}
          {upload.isPending && (
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>Загрузка...</span>
                <span>{uploadProgress}%</span>
              </div>
              <Progress value={uploadProgress} className="h-2" />
            </div>
          )}

          {/* Upload error */}
          {upload.isError && (
            <Alert variant="destructive">
              <AlertTriangle className="h-4 w-4" />
              <AlertDescription>{upload.error?.message || 'Ошибка загрузки'}</AlertDescription>
            </Alert>
          )}

          {/* Info */}
          <p className="text-xs text-muted-foreground text-center">
            После загрузки документ будет отправлен на проверку администратору
          </p>
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={handleClose} disabled={upload.isPending}>
            Отмена
          </Button>
          <Button
            onClick={handleUpload}
            disabled={!file || upload.isPending}
            className="min-w-24"
          >
            {upload.isPending ? 'Загружаю...' : 'Загрузить'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
