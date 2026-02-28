/**
 * PriceCalculator — авторасчёт рекомендуемой стоимости перевозки
 *
 * Логика:
 *   base = distanceKm * ratePerKm   (ratePerKm зависит от типа транспорта и груза)
 *   + надбавка за вес / объём
 *   + надбавка Cold Chain / ADR / международный
 *   = рекомендованный диапазон [min, max]
 */
import { useMemo } from "react";
import { Calculator, TrendingUp, Info } from "lucide-react";
import { useCurrency } from "@/contexts/CurrencyContext";

// Базовые тарифы (USD/км) по типу транспорта
const RATE_PER_KM: Record<string, number> = {
  minivan:      0.30,
  closed_van:   0.45,
  tent:         0.55,
  flatbed:      0.60,
  refrigerator: 0.75,
  container:    0.80,
  tank:         0.85,
  oversized:    1.20,
  default:      0.50,
};

// Условная дистанция по регионам (км от Ташкента)
const REGION_DISTANCE: Record<string, number> = {
  uzbekistan:   300,
  kazakhstan:   1200,
  kyrgyzstan:   700,
  tajikistan:   500,
  turkmenistan: 900,
  afghanistan:  600,
  russia:       3500,
  turkey:       4200,
  china:        3800,
  uae:          5000,
  germany:      6500,
  poland:       6000,
  georgia:      3000,
  azerbaijan:   2800,
  iran:         2200,
  india:        4500,
};

interface PriceCalcProps {
  pickupRegion: string;
  deliveryRegion: string;
  vehicleType: string;
  weightKg: number;
  isColdChain: boolean;
  isAdr: boolean;
  isInternational: boolean;
  /** Called when user clicks "Использовать" */
  onApply?: (price: number) => void;
}

export const PriceCalculator = ({
  pickupRegion,
  deliveryRegion,
  vehicleType,
  weightKg,
  isColdChain,
  isAdr,
  isInternational,
  onApply,
}: PriceCalcProps) => {
  const { format: fmtCurrency, currency } = useCurrency();

  const calc = useMemo(() => {
    if (!pickupRegion || !deliveryRegion) return null;

    const d1 = REGION_DISTANCE[pickupRegion] ?? 500;
    const d2 = REGION_DISTANCE[deliveryRegion] ?? 500;
    // Rough estimate: longer leg as route base
    const distanceKm = Math.abs(d1 - d2) > 200 ? Math.max(d1, d2) : (d1 + d2) / 2;

    const rateBase = RATE_PER_KM[vehicleType] ?? RATE_PER_KM.default;

    // Base price
    let priceUSD = distanceKm * rateBase;

    // Weight surcharge (>1000 kg: +$0.001/kg)
    if (weightKg > 1000) priceUSD += (weightKg - 1000) * 0.001;

    // Special cargo multipliers
    if (isColdChain) priceUSD *= 1.35;
    if (isAdr)       priceUSD *= 1.40;
    if (isInternational) priceUSD *= 1.25;

    const min = Math.round(priceUSD * 0.85);
    const max = Math.round(priceUSD * 1.15);
    const suggested = Math.round(priceUSD);

    return { min, max, suggested, distanceKm: Math.round(distanceKm) };
  }, [pickupRegion, deliveryRegion, vehicleType, weightKg, isColdChain, isAdr, isInternational]);

  if (!calc) return null;

  return (
    <div className="rounded-xl border border-primary/20 bg-primary/5 dark:bg-primary/10 p-4 space-y-3">
      {/* Header */}
      <div className="flex items-center gap-2">
        <Calculator className="w-4 h-4 text-primary shrink-0" />
        <span className="text-sm font-semibold text-primary">Рекомендуемая цена</span>
        <span className="ml-auto text-[10px] text-muted-foreground">~{calc.distanceKm} км</span>
      </div>

      {/* Price range */}
      <div className="flex items-center gap-3">
        <div className="flex-1 text-center p-2 rounded-lg bg-background border">
          <p className="text-[10px] text-muted-foreground uppercase tracking-wide mb-0.5">Мин.</p>
          <p className="text-sm font-bold text-muted-foreground">{fmtCurrency(calc.min, "USD")}</p>
        </div>
        <TrendingUp className="w-4 h-4 text-primary shrink-0" />
        <div className="flex-1 text-center p-2 rounded-lg bg-primary/10 border border-primary/30">
          <p className="text-[10px] text-primary uppercase tracking-wide mb-0.5">Рекоменд.</p>
          <p className="text-base font-bold text-primary">{fmtCurrency(calc.suggested, "USD")}</p>
        </div>
        <TrendingUp className="w-4 h-4 text-primary shrink-0 rotate-180" />
        <div className="flex-1 text-center p-2 rounded-lg bg-background border">
          <p className="text-[10px] text-muted-foreground uppercase tracking-wide mb-0.5">Макс.</p>
          <p className="text-sm font-bold text-muted-foreground">{fmtCurrency(calc.max, "USD")}</p>
        </div>
      </div>

      {/* Multipliers */}
      {(isColdChain || isAdr || isInternational) && (
        <div className="flex flex-wrap gap-1.5 text-[10px]">
          {isColdChain    && <span className="px-2 py-0.5 rounded-full bg-cyan-100 text-cyan-700 dark:bg-cyan-900/30 dark:text-cyan-300 font-medium">❄️ +35% Cold Chain</span>}
          {isAdr          && <span className="px-2 py-0.5 rounded-full bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300 font-medium">⚠️ +40% ADR</span>}
          {isInternational && <span className="px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300 font-medium">🌍 +25% Межд.</span>}
        </div>
      )}

      {/* Apply button */}
      {onApply && (
        <button
          type="button"
          onClick={() => onApply(calc.suggested)}
          className="w-full text-center text-xs font-semibold text-primary hover:text-primary/80 border border-primary/30 rounded-lg py-1.5 hover:bg-primary/10 transition-colors"
        >
          Использовать {fmtCurrency(calc.suggested, "USD")} как мою цену
        </button>
      )}

      <div className="flex items-start gap-1.5 text-[10px] text-muted-foreground">
        <Info className="w-3 h-3 shrink-0 mt-0.5" />
        <span>Расчёт приблизительный. Окончательная цена согласуется с перевозчиком.</span>
      </div>
    </div>
  );
};
