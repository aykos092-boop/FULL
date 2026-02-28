/**
 * DealLiveStatus — лёгкий inline-виджет состояния водителя.
 * Показывается прямо в карточке сделки на дашборде, без перехода на страницу трекинга.
 * Подписывается на Supabase Realtime канал driver:{dealId}.
 */

import { useClientTracking } from "@/hooks/useClientTracking";
import { Navigation, Wifi, WifiOff, Clock } from "lucide-react";
import { Link } from "react-router-dom";

interface Props {
  dealId: string;
}

export const DealLiveStatus = ({ dealId }: Props) => {
  const tracking = useClientTracking(dealId, null);

  /* No data yet — channel connecting */
  if (!tracking.location && !tracking.isOnline) {
    return (
      <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-muted/50 border border-border text-xs text-muted-foreground">
        <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground/50 animate-pulse" />
        GPS водителя ожидается…
      </div>
    );
  }

  return (
    <Link
      to={`/tracking/${dealId}`}
      className="flex items-center gap-3 px-3 py-2.5 rounded-xl border border-border bg-background hover:bg-muted/40 active:scale-[.99] transition-all text-xs group"
    >
      {/* Online / Offline dot */}
      <div className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${
        tracking.isOnline
          ? "bg-green-100 dark:bg-green-900/40"
          : "bg-muted"
      }`}>
        {tracking.isOnline
          ? <Wifi    className="w-3.5 h-3.5 text-green-600 dark:text-green-400" />
          : <WifiOff className="w-3.5 h-3.5 text-muted-foreground" />
        }
      </div>

      <div className="flex-1 min-w-0">
        {/* Status label */}
        <p className={`font-semibold leading-tight ${
          tracking.isOnline ? "text-green-700 dark:text-green-400" : "text-muted-foreground"
        }`}>
          {tracking.isOnline ? "Водитель онлайн" : "Последняя позиция"}
        </p>

        {/* Secondary info */}
        <div className="flex items-center gap-2 mt-0.5 text-muted-foreground">
          {tracking.distKm != null && (
            <span className="flex items-center gap-1">
              <Navigation className="w-2.5 h-2.5" />
              {tracking.distKm.toFixed(1)} км до точки
            </span>
          )}
          {tracking.etaMinutes != null && (
            <span className="flex items-center gap-1">
              <Clock className="w-2.5 h-2.5" />
              ~{tracking.etaMinutes < 60
                  ? `${Math.round(tracking.etaMinutes)} мин`
                  : `${Math.floor(tracking.etaMinutes / 60)} ч ${Math.round(tracking.etaMinutes % 60)} мин`}
            </span>
          )}
          {!tracking.isOnline && tracking.lastSeenAgo != null && (
            <span>{tracking.lastSeenAgo} сек. назад</span>
          )}
        </div>
      </div>

      {/* Tap hint */}
      <span className="text-muted-foreground/50 group-hover:text-primary transition-colors shrink-0">
        →
      </span>
    </Link>
  );
};
