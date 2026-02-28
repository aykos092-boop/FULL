/**
 * CargoInsurance — калькулятор страхования груза + загрузка полиса
 *
 * Показывается в форме создания заказа (внутри CreateOrderForm)
 * и в карточке сделки (DealChat).
 */

import { useState, useMemo } from "react";
import { Shield, ChevronDown, ChevronUp, Upload, CheckCircle, Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useCurrency } from "@/contexts/CurrencyContext";
import { cn } from "@/lib/utils";

// ── Страховые тарифы ────────────────────────────────────────────────────────

interface InsuranceRate {
  name: string;
  domestic: number;   // % от стоимости груза для внутренних перевозок
  international: number; // % от стоимости груза для международных
  description: string;
}

const INSURANCE_TYPES: Record<string, InsuranceRate> = {
  basic: {
    name: "Базовое (от полной гибели)",
    domestic: 0.1,
    international: 0.15,
    description: "Покрывает только полную гибель груза. Минимальная защита.",
  },
  standard: {
    name: "Стандартное (от всех рисков)",
    domestic: 0.25,
    international: 0.35,
    description: "Покрывает повреждения, кражу, пожар, ДТП. Оптимальный выбор.",
  },
  comprehensive: {
    name: "Расширенное (включая таможню)",
    domestic: 0.4,
    international: 0.6,
    description: "Полное покрытие включая таможенные риски, порчу, утрату документов.",
  },
};

// ── Компонент ────────────────────────────────────────────────────────────────

interface CargoInsuranceProps {
  cargoValueUSD?: number; // Стоимость груза в USD (из поля цены заказа)
  isInternational?: boolean;
  orderId?: string;       // Если открыт в контексте сделки — для загрузки полиса
  onInsuranceChange?: (data: InsuranceData | null) => void;
}

export interface InsuranceData {
  type: string;
  cargoValue: number;
  premium: number;      // Страховая премия (к оплате)
  coverage: number;     // Сумма покрытия
  currency: string;
}

export const CargoInsurance = ({
  cargoValueUSD = 0,
  isInternational = false,
  orderId,
  onInsuranceChange,
}: CargoInsuranceProps) => {
  const { format, currency } = useCurrency();
  const [expanded, setExpanded] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [insuranceType, setInsuranceType] = useState<string>("standard");
  const [customValue, setCustomValue] = useState<string>("");
  const [policyUploaded, setPolicyUploaded] = useState(false);

  // Стоимость груза: используем custom или переданную из формы
  const cargoValue = useMemo(() => {
    const custom = parseFloat(customValue);
    return !isNaN(custom) && custom > 0 ? custom : cargoValueUSD;
  }, [customValue, cargoValueUSD]);

  // Расчёт страховой премии
  const calculation = useMemo(() => {
    if (!enabled || cargoValue <= 0) return null;
    const rate = INSURANCE_TYPES[insuranceType];
    const ratePercent = isInternational ? rate.international : rate.domestic;
    const premium = (cargoValue * ratePercent) / 100;
    const coverage = cargoValue * 1.1; // Покрытие = стоимость + 10% накладных расходов
    return { premium, coverage, ratePercent };
  }, [enabled, cargoValue, insuranceType, isInternational]);

  // Уведомляем родителя об изменении
  const handleChange = (newEnabled: boolean, type = insuranceType) => {
    setEnabled(newEnabled);
    if (!newEnabled || !calculation) {
      onInsuranceChange?.(null);
      return;
    }
    onInsuranceChange?.({
      type,
      cargoValue,
      premium: calculation.premium,
      coverage: calculation.coverage,
      currency,
    });
  };

  return (
    <div className={cn(
      "rounded-xl border transition-all",
      enabled
        ? "border-green-200 bg-green-50 dark:bg-green-950/20 dark:border-green-800"
        : "border-border bg-muted/20"
    )}>
      {/* Заголовок */}
      <button
        type="button"
        onClick={() => setExpanded(v => !v)}
        className="w-full flex items-center justify-between p-4 text-left"
      >
        <div className="flex items-center gap-3">
          <Shield className={cn("w-5 h-5", enabled ? "text-green-600" : "text-muted-foreground")} />
          <div>
            <span className={cn("font-medium text-sm", enabled && "text-green-700 dark:text-green-400")}>
              Страхование груза
            </span>
            {enabled && calculation && (
              <span className="ml-2 text-xs text-green-600 dark:text-green-400">
                Премия: {format(calculation.premium, "USD")}
              </span>
            )}
          </div>
          {enabled ? (
            <Badge className="bg-green-600 text-white text-xs">Включено</Badge>
          ) : (
            <Badge variant="outline" className="text-xs">Необязательно</Badge>
          )}
        </div>
        {expanded ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
      </button>

      {/* Тело */}
      {expanded && (
        <div className="px-4 pb-4 space-y-4 border-t border-border/50 pt-4">
          {/* Включить/выключить */}
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => handleChange(!enabled)}
              className={cn(
                "relative inline-flex h-6 w-11 items-center rounded-full transition-colors",
                enabled ? "bg-green-500" : "bg-muted"
              )}
            >
              <span className={cn(
                "inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform",
                enabled ? "translate-x-6" : "translate-x-1"
              )} />
            </button>
            <span className="text-sm text-muted-foreground">
              {enabled ? "Страхование включено" : "Включить страхование груза"}
            </span>
          </div>

          {enabled && (
            <>
              {/* Тип страхования */}
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                  Тип страхования
                </label>
                <Select value={insuranceType} onValueChange={(v) => {
                  setInsuranceType(v);
                  handleChange(true, v);
                }}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(INSURANCE_TYPES).map(([key, info]) => (
                      <SelectItem key={key} value={key}>
                        <div className="flex flex-col">
                          <span className="font-medium text-sm">{info.name}</span>
                          <span className="text-xs text-muted-foreground">
                            {isInternational ? info.international : info.domestic}% от стоимости
                          </span>
                        </div>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  {INSURANCE_TYPES[insuranceType].description}
                </p>
              </div>

              {/* Стоимость груза */}
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                  Задекларированная стоимость груза (USD)
                </label>
                <Input
                  type="number"
                  placeholder={cargoValueUSD > 0 ? `${cargoValueUSD} (из цены заказа)` : "Введите стоимость груза"}
                  value={customValue}
                  onChange={e => setCustomValue(e.target.value)}
                />
                {cargoValueUSD > 0 && !customValue && (
                  <p className="text-xs text-muted-foreground">
                    Используется стоимость из поля цены: ${cargoValueUSD.toLocaleString()}
                  </p>
                )}
              </div>

              {/* Расчёт */}
              {calculation && cargoValue > 0 && (
                <div className="rounded-lg bg-background border p-3 space-y-2">
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Расчёт страховки</p>
                  <div className="grid grid-cols-2 gap-3 text-sm">
                    <div>
                      <p className="text-xs text-muted-foreground">Стоимость груза</p>
                      <p className="font-medium">${cargoValue.toLocaleString()}</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Тариф</p>
                      <p className="font-medium">{calculation.ratePercent}%</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Сумма покрытия</p>
                      <p className="font-semibold text-green-600">${calculation.coverage.toLocaleString()}</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Страховая премия</p>
                      <p className="font-bold text-primary">{format(calculation.premium, "USD")}</p>
                    </div>
                  </div>
                  <div className="flex items-start gap-1.5 text-xs text-muted-foreground pt-1 border-t">
                    <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>Страховая премия добавляется к стоимости перевозки. Полис оформляется при заключении сделки.</span>
                  </div>
                </div>
              )}

              {/* Загрузка полиса (если в контексте сделки) */}
              {orderId && (
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                    Страховой полис
                  </label>
                  {policyUploaded ? (
                    <div className="flex items-center gap-2 text-sm text-green-600">
                      <CheckCircle className="w-4 h-4" />
                      <span>Полис загружен</span>
                    </div>
                  ) : (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="w-full gap-2"
                      onClick={() => setPolicyUploaded(true)}
                    >
                      <Upload className="w-4 h-4" />
                      Загрузить страховой полис (PDF)
                    </Button>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
};
