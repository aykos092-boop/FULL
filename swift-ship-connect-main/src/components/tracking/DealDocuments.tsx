/**
 * DealDocuments — обязательные документы сделки.
 *
 * Показывает 4 обязательных грузовых документа (накладная, счёт-фактура,
 * договор, акт приёма-передачи) для конкретного заказа.
 *
 * Права:
 *  • carrier — видит кнопку загрузки для каждого отсутствующего документа
 *  • client  — только просмотр (скачать / открыть)
 */

import { useRef, useState } from "react";
import {
  FileText, CheckCircle2, AlertCircle, Clock,
  Upload, ExternalLink, ChevronDown, ChevronUp, Loader2,
} from "lucide-react";
import { useOrderDocuments, useUploadDocument } from "@/hooks/useDocuments";
import { DOC_TYPE_LABELS } from "@/types/documents";
import type { LogisticsDocument } from "@/types/documents";

/* Required cargo docs for a shipment deal */
const REQUIRED_CARGO_DOCS: Array<{ doc_type: string; label: string; requiredAtDelivery?: boolean }> = [
  { doc_type: "waybill",        label: DOC_TYPE_LABELS.waybill        },
  { doc_type: "invoice",        label: DOC_TYPE_LABELS.invoice        },
  { doc_type: "contract",       label: DOC_TYPE_LABELS.contract       },
  { doc_type: "acceptance_act", label: DOC_TYPE_LABELS.acceptance_act, requiredAtDelivery: true },
];

interface Props {
  orderId: string;
  role:    "carrier" | "client";
}

/* ── Status badge helpers ──────────────────────────────────────────────── */
const STATUS_CFG = {
  uploaded: { label: "Загружен",  color: "text-green-600 dark:text-green-400",  bg: "bg-green-100 dark:bg-green-900/40",  Icon: CheckCircle2 },
  approved: { label: "Одобрен",   color: "text-emerald-600 dark:text-emerald-400", bg: "bg-emerald-100 dark:bg-emerald-900/40", Icon: CheckCircle2 },
  signed:   { label: "Подписан",  color: "text-blue-600 dark:text-blue-400",    bg: "bg-blue-100 dark:bg-blue-900/40",    Icon: CheckCircle2 },
  rejected: { label: "Отклонён",  color: "text-red-600 dark:text-red-400",      bg: "bg-red-100 dark:bg-red-900/40",      Icon: AlertCircle  },
  missing:  { label: "Требуется", color: "text-orange-600 dark:text-orange-400",bg: "bg-orange-100 dark:bg-orange-900/40",Icon: AlertCircle  },
};

/* ── Single document row ───────────────────────────────────────────────── */
const DocRow = ({
  docDef, doc, role, orderId, onUploaded,
}: {
  docDef: typeof REQUIRED_CARGO_DOCS[number];
  doc:    LogisticsDocument | undefined;
  role:   "carrier" | "client";
  orderId: string;
  onUploaded: () => void;
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { mutate: upload, isPending } = useUploadDocument();
  const [localError, setLocalError]   = useState<string | null>(null);

  const status  = doc?.status ?? "missing";
  const cfg     = STATUS_CFG[status] ?? STATUS_CFG.missing;
  const Icon    = cfg.Icon;
  const hasFile = !!doc?.file_path;

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLocalError(null);

    if (file.size > 20 * 1024 * 1024) {
      setLocalError("Макс. 20 МБ");
      return;
    }

    upload(
      { file, doc_category: "cargo", doc_type: docDef.doc_type, order_id: orderId },
      {
        onSuccess: () => { onUploaded(); if (fileInputRef.current) fileInputRef.current.value = ""; },
        onError:   (err) => setLocalError(err.message),
      },
    );
  };

  return (
    <div className="flex items-center gap-3 py-2.5 px-1">
      {/* Status icon */}
      <div className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${cfg.bg}`}>
        <Icon className={`w-3.5 h-3.5 ${cfg.color}`} />
      </div>

      {/* Label + meta */}
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-foreground leading-tight truncate">{docDef.label}</p>
        <div className="flex items-center gap-1.5 mt-0.5">
          <span className={`text-[10px] font-semibold ${cfg.color}`}>{cfg.label}</span>
          {docDef.requiredAtDelivery && status === "missing" && (
            <span className="text-[10px] text-muted-foreground">· при доставке</span>
          )}
          {doc?.uploaded_at && (
            <span className="text-[10px] text-muted-foreground">
              · {new Date(doc.uploaded_at).toLocaleDateString("ru-RU")}
            </span>
          )}
          {localError && <span className="text-[10px] text-destructive">{localError}</span>}
        </div>
      </div>

      {/* Actions */}
      <div className="shrink-0 flex items-center gap-1.5">
        {/* View / download if uploaded */}
        {hasFile && (
          <a
            href={`https://storage.googleapis.com/${doc!.file_path}`}
            target="_blank"
            rel="noopener noreferrer"
            className="w-7 h-7 rounded-full bg-muted hover:bg-muted/70 flex items-center justify-center transition-colors"
          >
            <ExternalLink className="w-3 h-3 text-muted-foreground" />
          </a>
        )}

        {/* Upload button — carrier only, when missing/rejected */}
        {role === "carrier" && (status === "missing" || status === "rejected") && (
          <>
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={isPending}
              className="w-7 h-7 rounded-full bg-primary/10 hover:bg-primary/20 flex items-center justify-center transition-colors disabled:opacity-50"
            >
              {isPending
                ? <Loader2 className="w-3 h-3 text-primary animate-spin" />
                : <Upload className="w-3 h-3 text-primary" />
              }
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,.doc,.docx"
              className="hidden"
              onChange={handleFile}
            />
          </>
        )}
      </div>
    </div>
  );
};

/* ════════════════════════════════════════════════════════════════════════ */
export const DealDocuments = ({ orderId, role }: Props) => {
  const { data: docs = [], refetch, isLoading } = useOrderDocuments(orderId);
  const [expanded, setExpanded] = useState(true);

  /* Count uploaded docs */
  const uploadedCount = REQUIRED_CARGO_DOCS.filter(d =>
    docs.some(doc => doc.doc_type === d.doc_type && doc.status !== "missing" && doc.status !== "rejected"),
  ).length;
  const totalCount = REQUIRED_CARGO_DOCS.length;
  const allDone = uploadedCount === totalCount;

  return (
    <div className={`rounded-2xl border overflow-hidden ${
      allDone ? "border-green-200 dark:border-green-800" : "border-orange-200 dark:border-orange-800"
    }`}>
      {/* Header — collapsible */}
      <button
        onClick={() => setExpanded(v => !v)}
        className={`w-full flex items-center gap-2.5 px-4 py-3 text-left transition-colors ${
          allDone
            ? "bg-green-50/60 dark:bg-green-900/10 hover:bg-green-50 dark:hover:bg-green-900/20"
            : "bg-orange-50/60 dark:bg-orange-900/10 hover:bg-orange-50 dark:hover:bg-orange-900/20"
        }`}
      >
        <FileText className={`w-4 h-4 shrink-0 ${allDone ? "text-green-600 dark:text-green-400" : "text-orange-600 dark:text-orange-400"}`} />
        <span className="text-sm font-semibold flex-1">Документы сделки</span>

        {isLoading ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin text-muted-foreground" />
        ) : (
          <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${
            allDone
              ? "bg-green-200 dark:bg-green-800 text-green-700 dark:text-green-300"
              : "bg-orange-200 dark:bg-orange-800 text-orange-700 dark:text-orange-300"
          }`}>
            {uploadedCount}/{totalCount}
          </span>
        )}

        {expanded
          ? <ChevronUp   className="w-3.5 h-3.5 text-muted-foreground" />
          : <ChevronDown className="w-3.5 h-3.5 text-muted-foreground" />
        }
      </button>

      {/* Document list */}
      {expanded && (
        <div className="px-3 divide-y divide-border">
          {REQUIRED_CARGO_DOCS.map(docDef => {
            const existing = docs.find(d => d.doc_type === docDef.doc_type);
            return (
              <DocRow
                key={docDef.doc_type}
                docDef={docDef}
                doc={existing}
                role={role}
                orderId={orderId}
                onUploaded={refetch}
              />
            );
          })}

          {/* Hint */}
          <div className="py-2.5 flex items-center gap-1.5">
            <Clock className="w-3 h-3 text-muted-foreground shrink-0" />
            <p className="text-[10px] text-muted-foreground">
              {role === "carrier"
                ? "Загрузите все документы до отправки груза"
                : "Все документы проверяются перед отправкой груза"}
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
