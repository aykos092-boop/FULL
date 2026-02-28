/**
 * VehicleTypeSelector — визуальный выбор типа транспорта
 * Используется в CreateOrderForm
 */
import { cn } from "@/lib/utils";

export interface VehicleType {
  value: string;
  label: string;
  icon: string;
  description: string;
  maxTon?: string;
}

export const VEHICLE_TYPES: VehicleType[] = [
  { value: "tent",         label: "Тентованный",   icon: "🚚", description: "Универсальный, боковая загрузка",  maxTon: "до 20 т" },
  { value: "refrigerator", label: "Рефрижератор",  icon: "❄️", description: "Температурный режим",             maxTon: "до 20 т" },
  { value: "closed_van",   label: "Крытый фургон", icon: "📦", description: "Закрытый кузов, сухогруз",        maxTon: "до 10 т" },
  { value: "flatbed",      label: "Бортовой",      icon: "🏗️", description: "Открытый борт, стройматериалы",  maxTon: "до 20 т" },
  { value: "tank",         label: "Цистерна",      icon: "🛢️", description: "Жидкости, нефтепродукты",        maxTon: "до 25 т" },
  { value: "container",    label: "Контейнер",     icon: "🗃️", description: "20/40 футовые контейнеры",       maxTon: "до 25 т" },
  { value: "oversized",    label: "Негабарит",     icon: "⚠️", description: "Крупногабаритный груз",          maxTon: "без огр." },
  { value: "minivan",      label: "Малотоннажный", icon: "🚐", description: "Газель, до 1.5 т",               maxTon: "до 1.5 т" },
];

interface VehicleTypeSelectorProps {
  value: string;
  onChange: (val: string) => void;
}

export const VehicleTypeSelector = ({ value, onChange }: VehicleTypeSelectorProps) => {
  return (
    <div className="space-y-2">
      <label className="text-sm font-medium text-foreground">
        Тип транспорта
      </label>
      <p className="text-xs text-muted-foreground -mt-1">
        Перевозчики с подходящим транспортом увидят заказ в приоритете
      </p>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {VEHICLE_TYPES.map((vt) => {
          const selected = value === vt.value;
          return (
            <button
              key={vt.value}
              type="button"
              onClick={() => onChange(selected ? "" : vt.value)}
              className={cn(
                "flex flex-col items-center gap-1 p-3 rounded-xl border text-center transition-all",
                "hover:border-primary/50 hover:bg-primary/5",
                selected
                  ? "border-primary bg-primary/10 shadow-sm"
                  : "border-border bg-muted/20"
              )}
            >
              <span className="text-2xl leading-none">{vt.icon}</span>
              <span className={cn(
                "text-xs font-semibold leading-tight",
                selected ? "text-primary" : "text-foreground"
              )}>
                {vt.label}
              </span>
              <span className="text-[10px] text-muted-foreground leading-tight">
                {vt.maxTon}
              </span>
            </button>
          );
        })}
      </div>
      {value && (
        <p className="text-xs text-muted-foreground">
          {VEHICLE_TYPES.find(v => v.value === value)?.description}
        </p>
      )}
    </div>
  );
};
