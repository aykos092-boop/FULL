/**
 * SignatureDialog — OTP-подпись документа.
 *
 * Шаги:
 *  1. Кнопка "Отправить код" → вызов sign-document?action=send_otp
 *  2. Поле для ввода OTP (6 цифр) + таймер 3 минуты
 *  3. Кнопка "Подтвердить подпись" → вызов sign-document?action=verify_otp
 *  4. Успех: показ hash документа и времени подписания
 */

import { useState, useEffect } from 'react'
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { InputOTP, InputOTPGroup, InputOTPSlot } from '@/components/ui/input-otp'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { PenLine, ShieldCheck, AlertTriangle, Clock, Copy } from 'lucide-react'
import { useSignDocument } from '@/hooks/useDocuments'
import { toast } from 'sonner'

interface SignatureDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  documentId: string
  documentLabel: string
  orderId?: string
  driverId?: string
  vehicleId?: string
  onSigned?: () => void
}

type Step = 'init' | 'otp_sent' | 'success'

const OTP_EXPIRY_S = 180   // 3 minutes
const COOLDOWN_S   = 60    // 1 minute between sends

export function SignatureDialog({
  open,
  onOpenChange,
  documentId,
  documentLabel,
  orderId,
  driverId,
  vehicleId,
  onSigned,
}: SignatureDialogProps) {
  const [step, setStep] = useState<Step>('init')
  const [otpCode, setOtpCode] = useState('')
  const [phoneHint, setPhoneHint] = useState('')
  const [timeLeft, setTimeLeft] = useState(OTP_EXPIRY_S)
  const [cooldown, setCooldown] = useState(0)
  const [successData, setSuccessData] = useState<{ signed_at: string; doc_hash: string } | null>(null)
  const [error, setError] = useState<string | null>(null)

  const signDoc = useSignDocument()

  // Countdown timer
  useEffect(() => {
    if (step !== 'otp_sent') return
    const iv = setInterval(() => {
      setTimeLeft(t => {
        if (t <= 1) { clearInterval(iv); return 0 }
        return t - 1
      })
    }, 1000)
    return () => clearInterval(iv)
  }, [step])

  // Cooldown timer
  useEffect(() => {
    if (cooldown <= 0) return
    const iv = setInterval(() => setCooldown(c => Math.max(0, c - 1)), 1000)
    return () => clearInterval(iv)
  }, [cooldown])

  const formatTime = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

  const handleSendOtp = async () => {
    setError(null)
    try {
      const res = await signDoc.mutateAsync({
        params: { document_id: documentId, action: 'send_otp' },
        orderId,
        driverId,
        vehicleId,
      })

      setPhoneHint(res.phone_hint || '')
      setStep('otp_sent')
      setTimeLeft(OTP_EXPIRY_S)
      setCooldown(COOLDOWN_S)
      setOtpCode('')
      toast.success('Код отправлен в Telegram бот')
    } catch (err: any) {
      setError(err.message || 'Ошибка отправки кода')
    }
  }

  const handleVerify = async () => {
    if (otpCode.length < 4) {
      setError('Введите код из 4–6 цифр')
      return
    }
    setError(null)
    try {
      const res = await signDoc.mutateAsync({
        params: { document_id: documentId, action: 'verify_otp', otp_code: otpCode },
        orderId,
        driverId,
        vehicleId,
      })

      setSuccessData({
        signed_at: res.signed_at || new Date().toISOString(),
        doc_hash: res.doc_hash || '',
      })
      setStep('success')
      toast.success('Документ успешно подписан')
      onSigned?.()
    } catch (err: any) {
      setError(err.message || 'Неверный код')
      setOtpCode('')
    }
  }

  const handleClose = () => {
    if (signDoc.isPending) return
    setStep('init')
    setOtpCode('')
    setError(null)
    setSuccessData(null)
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <PenLine className="h-5 w-5 text-purple-600" />
            Подписание документа
          </DialogTitle>
          <DialogDescription className="font-medium text-foreground/80">
            {documentLabel}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">

          {/* Step: init */}
          {step === 'init' && (
            <div className="space-y-4">
              <div className="rounded-lg bg-muted/50 p-4 text-sm space-y-2">
                <p className="font-medium">Как работает OTP-подпись:</p>
                <ul className="list-disc list-inside text-muted-foreground space-y-1 text-xs">
                  <li>Вам придёт код подтверждения через Telegram бот</li>
                  <li>Код действует 3 минуты</li>
                  <li>После ввода кода создаётся запись подписи с хешем документа</li>
                  <li>История подписания сохраняется в audit log</li>
                </ul>
              </div>

              <div className="rounded-lg border border-amber-200 bg-amber-50/50 dark:border-amber-900 dark:bg-amber-950/20 p-3 text-xs text-amber-700 dark:text-amber-400">
                <AlertTriangle className="inline h-3.5 w-3.5 mr-1" />
                Подписывая документ, вы подтверждаете его достоверность. Подпись юридически значима.
              </div>
            </div>
          )}

          {/* Step: otp_sent */}
          {step === 'otp_sent' && (
            <div className="space-y-4">
              <div className="text-center space-y-1">
                <p className="text-sm text-muted-foreground">
                  Код отправлен на номер
                </p>
                <p className="font-mono font-medium">{phoneHint}</p>
              </div>

              <div className="flex flex-col items-center gap-3">
                <InputOTP
                  maxLength={6}
                  value={otpCode}
                  onChange={setOtpCode}
                >
                  <InputOTPGroup>
                    <InputOTPSlot index={0} />
                    <InputOTPSlot index={1} />
                    <InputOTPSlot index={2} />
                    <InputOTPSlot index={3} />
                    <InputOTPSlot index={4} />
                    <InputOTPSlot index={5} />
                  </InputOTPGroup>
                </InputOTP>

                {/* Timer */}
                <div className="flex items-center gap-2 text-sm">
                  <Clock className={`h-4 w-4 ${timeLeft < 30 ? 'text-red-500' : 'text-muted-foreground'}`} />
                  <span className={timeLeft < 30 ? 'text-red-500 font-medium' : 'text-muted-foreground'}>
                    {timeLeft > 0 ? `Код истекает через ${formatTime(timeLeft)}` : 'Код истёк'}
                  </span>
                </div>

                {/* Resend */}
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleSendOtp}
                  disabled={cooldown > 0 || signDoc.isPending}
                  className="text-xs"
                >
                  {cooldown > 0 ? `Повторно через ${cooldown}с` : 'Отправить код повторно'}
                </Button>
              </div>
            </div>
          )}

          {/* Step: success */}
          {step === 'success' && successData && (
            <div className="space-y-3">
              <div className="flex flex-col items-center gap-2 py-2">
                <ShieldCheck className="h-12 w-12 text-green-600" />
                <p className="font-semibold text-green-700 dark:text-green-400">Документ подписан!</p>
              </div>

              <div className="rounded-lg bg-muted/50 p-3 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Время подписания:</span>
                  <span className="font-medium">
                    {new Date(successData.signed_at).toLocaleString('ru-RU')}
                  </span>
                </div>
                <div className="flex items-start justify-between gap-2">
                  <span className="text-muted-foreground flex-shrink-0">SHA-256 хеш:</span>
                  <div className="flex items-center gap-1">
                    <code className="font-mono text-xs truncate max-w-[160px]" title={successData.doc_hash}>
                      {successData.doc_hash.slice(0, 16)}…
                    </code>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-5 w-5"
                      onClick={() => {
                        navigator.clipboard.writeText(successData.doc_hash)
                        toast.success('Хеш скопирован')
                      }}
                    >
                      <Copy className="h-3 w-3" />
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Error */}
          {error && (
            <Alert variant="destructive">
              <AlertTriangle className="h-4 w-4" />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
        </div>

        <DialogFooter className="gap-2">
          {step === 'success' ? (
            <Button onClick={handleClose} className="w-full">Закрыть</Button>
          ) : step === 'init' ? (
            <>
              <Button variant="outline" onClick={handleClose}>Отмена</Button>
              <Button onClick={handleSendOtp} disabled={signDoc.isPending}
                className="bg-purple-600 hover:bg-purple-700">
                {signDoc.isPending ? 'Отправка...' : 'Отправить код'}
              </Button>
            </>
          ) : (
            <>
              <Button variant="outline" onClick={handleClose} disabled={signDoc.isPending}>Отмена</Button>
              <Button
                onClick={handleVerify}
                disabled={otpCode.length < 4 || signDoc.isPending || timeLeft === 0}
                className="bg-purple-600 hover:bg-purple-700"
              >
                {signDoc.isPending ? 'Проверка...' : 'Подтвердить подпись'}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
