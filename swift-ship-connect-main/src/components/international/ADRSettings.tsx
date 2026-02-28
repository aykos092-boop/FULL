/**
 * ADRSettings — настройка перевозки опасных грузов (ADR)
 *
 * Отображается в форме создания заказа. Позволяет указать класс ADR,
 * номер ООН, группу упаковки и особые условия.
 */

import { useState } from "react";
import { AlertTriangle, ChevronDown, ChevronUp, Info } from "lucide-react";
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

// ── ADR классы опасных грузов ────────────────────────────────────────────────

const ADR_CLASSES = [
  { value: "1",   label: "Класс 1",  name: "Взрывчатые вещества",                  icon: "💥", color: "orange" },
  { value: "2",   label: "Класс 2",  name: "Газы",                                 icon: "🫧", color: "green"  },
  { value: "3",   label: "Класс 3",  name: "Легковоспламеняющиеся жидкости",       icon: "🔥", color: "red"    },
  { value: "4.1", label: "Класс 4.1",name: "Легковосп. твёрдые вещества",          icon: "🔥", color: "red"    },
  { value: "4.2", label: "Класс 4.2",name: "Самовозгорающиеся вещества",           icon: "🌡️", color: "orange" },
  { value: "4.3", label: "Класс 4.3",name: "Вещества, выделяющие газы при контакте с водой", icon: "💧", color: "blue" },
  { value: "5.1", label: "Класс 5.1",name: "Окисляющие вещества",                 icon: "⚗️", color: "yellow" },
  { value: "5.2", label: "Класс 5.2",name: "Органические пероксиды",              icon: "⚗️", color: "yellow" },
  { value: "6.1", label: "Класс 6.1",name: "Токсичные вещества",                  icon: "☠️", color: "green"  },
  { value: "6.2", label: "Класс 6.2",name: "Инфекционные вещества",               icon: "🦠", color: "green"  },
  { value: "7",   label: "Класс 7",  name: "Радиоактивные материалы",              icon: "☢️", color: "yellow" },
  { value: "8",   label: "Класс 8",  name: "Коррозионные вещества",               icon: "🧪", color: "gray"   },
  { value: "9",   label: "Класс 9",  name: "Прочие опасные вещества",             icon: "⚠️", color: "gray"   },
];

const PACKAGING_GROUPS = [
  { value: "I",   label: "Группа I — Высокая опасность" },
  { value: "II",  label: "Группа II — Средняя опасность" },
  { value: "III", label: "Группа III — Низкая опасность" },
];

// ── Экспортируемые типы ──────────────────────────────────────────────────────

export interface ADRData {
  adrClass: string;
  unNumber: string;
  packagingGroup: string;
  properShippingName?: string;
}

interface ADRSettingsProps {
  onChange?: (data: ADRData | null) => void;
}

// ── Компонент ────────────────────────────────────────────────────────────────

export const ADRSettings = ({ onChange }: ADRSettingsProps) => {
  const [enabled, setEnabled] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [adrClass, setAdrClass] = useState("3");
  const [unNumber, setUnNumber] = useState("");
  const [packagingGroup, setPackagingGroup] = useState("II");
  const [shippingName, setShippingName] = useState("");

  const selectedClass = ADR_CLASSES.find(c => c.value === adrClass);

  const notify = (en = enabled, cls = adrClass, un = unNumber, pg = packagingGroup, name = shippingName) => {
    if (!en) { onChange?.(null); return; }
    onChange?.({ adrClass: cls, unNumber: un, packagingGroup: pg, properShippingName: name });
  };

  const toggle = () => {
    const next = !enabled;
    setEnabled(next);
    setExpanded(next);
    notify(next);
  };

  return (
    <div className={cn(
      "rounded-xl border transition-all",
      enabled
        ? "border-red-200 bg-red-50 dark:bg-red-950/20 dark:border-red-800"
        : "border-border bg-muted/20"
    )}>
      {/* Заголовок */}
      <button
        type="button"
        onClick={() => setExpanded(v => !v)}
        className="w-full flex items-center justify-between p-4 text-left"
      >
        <div className="flex items-center gap-3">
          <AlertTriangle className={cn("w-5 h-5", enabled ? "text-red-600" : "text-muted-foreground")} />
          <div>
            <span className={cn("font-medium text-sm", enabled && "text-red-700 dark:text-red-400")}>
              Опасный груз (ADR)
            </span>
            {enabled && selectedClass && (
              <span className="ml-2 text-xs text-red-500">
                {selectedClass.icon} Класс {selectedClass.value} — {selectedClass.name}
              </span>
            )}
          </div>
          {enabled ? (
            <Badge className="bg-red-600 text-white text-xs">ADR</Badge>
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
              onClick={toggle}
              className={cn(
                "relative inline-flex h-6 w-11 items-center rounded-full transition-colors",
                enabled ? "bg-red-500" : "bg-muted"
              )}
            >
              <span className={cn(
                "inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform",
                enabled ? "translate-x-6" : "translate-x-1"
              )} />
            </button>
            <span className="text-sm text-muted-foreground">
              {enabled ? "Груз содержит опасные вещества (ADR)" : "Включить ADR режим"}
            </span>
          </div>

          {enabled && (
            <>
              {/* Предупреждение */}
              <div className="flex items-start gap-2 text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 rounded-lg p-3">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>
                  Перевозка ADR требует: специального транспорта, ADR-сертификата водителя,
                  обученного экипажа и аварийной карточки. Перевозчики без ADR-допуска не видят этот заказ.
                </span>
              </div>

              {/* Класс ADR */}
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                  Класс опасности (ADR)
                </label>
                <Select value={adrClass} onValueChange={v => { setAdrClass(v); notify(true, v); }}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ADR_CLASSES.map(c => (
                      <SelectItem key={c.value} value={c.value}>
                        <span className="mr-2">{c.icon}</span>
                        <span className="font-medium">{c.label}</span>
                        <span className="text-muted-foreground ml-2 text-xs">— {c.name}</span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Номер ООН */}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-muted-foreground">Номер ООН (UN)</label>
                  <Input
                    placeholder="UN 1203"
                    value={unNumber}
                    onChange={e => { setUnNumber(e.target.value); notify(true, adrClass, e.target.value); }}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-muted-foreground">Группа упаковки</label>
                  <Select value={packagingGroup} onValueChange={v => { setPackagingGroup(v); notify(true, adrClass, unNumber, v); }}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {PACKAGING_GROUPS.map(pg => (
                        <SelectItem key={pg.value} value={pg.value}>{pg.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Официальное наименование */}
              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground">
                  Официальное наименование для перевозки (Proper Shipping Name)
                </label>
                <Input
                  placeholder="Например: БЕНЗИН, ТОПЛИВО АВИАЦИОННОЕ..."
                  value={shippingName}
                  onChange={e => { setShippingName(e.target.value); notify(true, adrClass, unNumber, packagingGroup, e.target.value); }}
                />
              </div>

              {/* Подсказка */}
              <div className="flex items-start gap-2 text-xs text-muted-foreground bg-muted/30 rounded-lg p-3">
                <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>
                  Номер ООН и наименование указаны в паспорте безопасности (SDS/MSDS) вещества.
                  Водитель обязан иметь аварийную карточку (КЕМЛЕР) при себе.
                </span>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
