/**
 * ColdChainSettings — настройки перевозки рефрижераторного груза
 *
 * Отображается в форме создания заказа при выборе типа груза
 * требующего температурного режима.
 */

import { useState } from "react";
import { Thermometer, ChevronDown, ChevronUp, AlertTriangle, Info } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";

// ── Температурные режимы ─────────────────────────────────────────────────────

const TEMP_REGIMES = [
  { value: "frozen",      label: "Заморозка",           range: "−18°C и ниже",   icon: "🧊", color: "blue"   },
  { value: "chilled",     label: "Охлаждённый",         range: "0°C ... +5°C",   icon: "❄️", color: "cyan"   },
  { value: "fresh",       label: "Свежий",              range: "+2°C ... +8°C",  icon: "🌿", color: "green"  },
  { value: "ambient",     label: "Контролируемый",      range: "+15°C ... +25°C",icon: "🌡️", color: "orange" },
  { value: "pharma",      label: "Фармацевтический",    range: "+2°C ... +8°C",  icon: "💊", color: "purple" },
  { value: "custom",      label: "Произвольный",        range: "задаётся вручную",icon: "⚙️", color: "gray"   },
];

// Типы грузов, для которых Cold Chain включается автоматически
export const COLD_CHAIN_CARGO_KEYWORDS = [
  "мясо", "рыба", "молоко", "фрукт", "овощ", "ягод", "мороженое",
  "лекарств", "медикамент", "фармацевт", "вакцин", "инсулин",
  "цветы", "зелень", "колбас", "dairy", "meat", "fish", "pharma", "vaccine",
];

// ── Компонент ────────────────────────────────────────────────────────────────

export interface ColdChainData {
  regime: string;
  minTemp: number;
  maxTemp: number;
  humidity?: number;
  specialRequirements?: string;
}

interface ColdChainSettingsProps {
  cargoType?: string;
  onChange?: (data: ColdChainData | null) => void;
}

export const ColdChainSettings = ({ cargoType = "", onChange }: ColdChainSettingsProps) => {
  // Авто-определение по типу груза
  const autoDetected = COLD_CHAIN_CARGO_KEYWORDS.some(kw =>
    cargoType.toLowerCase().includes(kw)
  );

  const [enabled, setEnabled] = useState(autoDetected);
  const [expanded, setExpanded] = useState(autoDetected);
  const [regime, setRegime] = useState("chilled");
  const [minTemp, setMinTemp] = useState("-2");
  const [maxTemp, setMaxTemp] = useState("8");
  const [humidity, setHumidity] = useState("85");
  const [specialReq, setSpecialReq] = useState("");

  const selectedRegime = TEMP_REGIMES.find(r => r.value === regime);

  // Устанавливаем диапазоны при выборе режима
  const handleRegimeChange = (val: string) => {
    setRegime(val);
    switch (val) {
      case "frozen":      setMinTemp("-25"); setMaxTemp("-18"); break;
      case "chilled":     setMinTemp("0");   setMaxTemp("5");  break;
      case "fresh":       setMinTemp("2");   setMaxTemp("8");  break;
      case "ambient":     setMinTemp("15");  setMaxTemp("25"); break;
      case "pharma":      setMinTemp("2");   setMaxTemp("8");  setHumidity("60"); break;
    }
    notifyChange(val, minTemp, maxTemp);
  };

  const notifyChange = (r = regime, min = minTemp, max = maxTemp) => {
    if (!enabled) { onChange?.(null); return; }
    onChange?.({
      regime: r,
      minTemp: parseFloat(min) || 0,
      maxTemp: parseFloat(max) || 0,
      humidity: parseFloat(humidity) || undefined,
      specialRequirements: specialReq || undefined,
    });
  };

  const toggle = () => {
    const next = !enabled;
    setEnabled(next);
    setExpanded(next);
    if (!next) onChange?.(null);
    else notifyChange();
  };

  return (
    <div className={cn(
      "rounded-xl border transition-all",
      enabled
        ? "border-blue-200 bg-blue-50 dark:bg-blue-950/20 dark:border-blue-800"
        : "border-border bg-muted/20"
    )}>
      {/* Заголовок */}
      <button
        type="button"
        onClick={() => setExpanded(v => !v)}
        className="w-full flex items-center justify-between p-4 text-left"
      >
        <div className="flex items-center gap-3">
          <Thermometer className={cn("w-5 h-5", enabled ? "text-blue-600" : "text-muted-foreground")} />
          <div>
            <span className={cn("font-medium text-sm", enabled && "text-blue-700 dark:text-blue-300")}>
              Температурный режим (Cold Chain)
            </span>
            {enabled && selectedRegime && (
              <span className="ml-2 text-xs text-blue-500">
                {selectedRegime.label} · {selectedRegime.range}
              </span>
            )}
          </div>
          {autoDetected && !enabled && (
            <Badge variant="outline" className="text-xs text-amber-600 border-amber-300">
              Рекомендуется
            </Badge>
          )}
          {enabled && (
            <Badge className="bg-blue-600 text-white text-xs">Активен</Badge>
          )}
        </div>
        {expanded ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
      </button>

      {/* Тело */}
      {expanded && (
        <div className="px-4 pb-4 space-y-4 border-t border-border/50 pt-4">
          {/* Авто-детект баннер */}
          {autoDetected && (
            <div className="flex items-start gap-2 text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-lg p-3">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>
                По типу груза <strong>«{cargoType}»</strong> обнаружена необходимость температурного режима.
                Перевозчики с рефрижераторами видят этот заказ в приоритете.
              </span>
            </div>
          )}

          {/* Включить/выключить */}
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={toggle}
              className={cn(
                "relative inline-flex h-6 w-11 items-center rounded-full transition-colors",
                enabled ? "bg-blue-500" : "bg-muted"
              )}
            >
              <span className={cn(
                "inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform",
                enabled ? "translate-x-6" : "translate-x-1"
              )} />
            </button>
            <span className="text-sm text-muted-foreground">
              {enabled ? "Требуется температурный режим" : "Включить Cold Chain"}
            </span>
          </div>

          {enabled && (
            <>
              {/* Режим */}
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                  Температурный режим
                </label>
                <Select value={regime} onValueChange={handleRegimeChange}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {TEMP_REGIMES.map(r => (
                      <SelectItem key={r.value} value={r.value}>
                        <span className="mr-2">{r.icon}</span>
                        <span className="font-medium">{r.label}</span>
                        <span className="text-muted-foreground ml-2 text-xs">{r.range}</span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Диапазон температур */}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-muted-foreground">Мин. температура (°C)</label>
                  <Input
                    type="number"
                    value={minTemp}
                    onChange={e => { setMinTemp(e.target.value); notifyChange(regime, e.target.value, maxTemp); }}
                    placeholder="-2"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-muted-foreground">Макс. температура (°C)</label>
                  <Input
                    type="number"
                    value={maxTemp}
                    onChange={e => { setMaxTemp(e.target.value); notifyChange(regime, minTemp, e.target.value); }}
                    placeholder="8"
                  />
                </div>
              </div>

              {/* Влажность */}
              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground">Влажность (%)</label>
                <Input
                  type="number"
                  value={humidity}
                  onChange={e => setHumidity(e.target.value)}
                  placeholder="85"
                  min={0}
                  max={100}
                />
              </div>

              {/* Особые требования */}
              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground">Особые требования</label>
                <Input
                  value={specialReq}
                  onChange={e => setSpecialReq(e.target.value)}
                  placeholder="Например: не допускать разморозки, перегрузку только в закрытом помещении..."
                />
              </div>

              {/* Информация */}
              <div className="flex items-start gap-2 text-xs text-muted-foreground bg-muted/30 rounded-lg p-3">
                <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>
                  Заказы с Cold Chain видят только перевозчики с рефрижераторным транспортом.
                  Водитель обязан вести журнал температур в пути.
                </span>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
