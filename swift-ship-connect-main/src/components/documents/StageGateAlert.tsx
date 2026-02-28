/**
 * StageGateAlert — блокирующий блок с предупреждением о недостающих документах.
 * Показывается перед кнопками "Принять заказ" / "Начать рейс".
 */

import { ShieldOff, CheckCircle2, AlertTriangle } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import type { GateCheckResult } from '@/types/documents'
import { DOC_TYPE_LABELS, CATEGORY_LABELS } from '@/types/documents'

const GATE_LABELS: Record<string, string> = {
  before_accept:    'Принятие заказа',
  before_departure: 'Начало рейса',
  international:    'Международные перевозки',
}

interface StageGateAlertProps {
  gateResult: GateCheckResult
  /** If true, blocks action button (caller should check gateResult.passed) */
  className?: string
}

export function StageGateAlert({ gateResult, className = '' }: StageGateAlertProps) {
  const stageLabel = GATE_LABELS[gateResult.stage] ?? gateResult.stage

  if (gateResult.passed) {
    return (
      <Alert className={`border-green-200 bg-green-50/50 dark:border-green-900 dark:bg-green-950/20 ${className}`}>
        <CheckCircle2 className="h-4 w-4 text-green-600" />
        <AlertTitle className="text-green-700 dark:text-green-400">
          Документы в порядке
        </AlertTitle>
        <AlertDescription className="text-green-600 dark:text-green-500">
          Все обязательные документы для "{stageLabel}" проверены и одобрены.
        </AlertDescription>
      </Alert>
    )
  }

  return (
    <Alert
      variant="destructive"
      className={`border-red-300 bg-red-50/50 dark:border-red-800 dark:bg-red-950/20 ${className}`}
    >
      <ShieldOff className="h-4 w-4" />
      <AlertTitle className="flex items-center gap-2">
        Требуются документы
        <Badge variant="destructive" className="text-xs font-normal">
          {gateResult.missing.length} из требуемых
        </Badge>
      </AlertTitle>
      <AlertDescription className="mt-2">
        <p className="text-sm mb-2">
          Для "{stageLabel}" не хватает следующих одобренных документов:
        </p>
        <ul className="space-y-1">
          {gateResult.missing.map((req) => (
            <li key={`${req.category}-${req.doc_type}`}
              className="flex items-center gap-2 text-sm">
              <AlertTriangle className="h-3.5 w-3.5 flex-shrink-0" />
              <span>
                <span className="text-xs text-muted-foreground">
                  [{CATEGORY_LABELS[req.category]}]
                </span>{' '}
                {DOC_TYPE_LABELS[req.doc_type] ?? req.doc_type}
              </span>
            </li>
          ))}
        </ul>
        <p className="text-xs mt-3 text-muted-foreground">
          Загрузите документы во вкладке "Документы" и дождитесь проверки администратором.
        </p>
      </AlertDescription>
    </Alert>
  )
}
