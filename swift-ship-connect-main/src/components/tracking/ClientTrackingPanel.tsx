import { useState, useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useClientTracking } from "@/hooks/useClientTracking";
import { DRIVER_STATUS_LABELS } from "@/hooks/useDriverTracking";
import { MAPBOX_CONFIG } from "@/config/mapbox";
import { LiveMap } from "./LiveMap";
import { DealDocuments } from "./DealDocuments";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import {
  ArrowLeft,
  Phone,
  MessageSquare,
  Truck,
  Package,
  MapPin,
  CheckCircle,
  Clock,
  Navigation,
  Wifi,
  WifiOff,
  Banknote,
  ChevronDown,
  ChevronUp,
  Loader2,
  Share2,
  RefreshCw,
  Camera,
  ExternalLink,
  Globe,
  AlertTriangle,
  Thermometer,
} from "lucide-react";

/* ─── Types ──────────────────────────────────────────────────────────────── */
interface Deal {
  id: string;
  status: string;
  agreed_price: number;
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
  carrier_id: string;
  order_id: string | null;
  proof_photo_url: string | null;
  order?: {
    pickup_address: string;
    delivery_address: string;
    cargo_type: string;
    weight: number;
    is_international?: boolean | null;
    is_adr?: boolean | null;
    adr_class?: string | null;
    is_cold_chain?: boolean | null;
    cold_temp_min?: number | null;
    cold_temp_max?: number | null;
    pickup_country?: string | null;
    delivery_country?: string | null;
    incoterms?: string | null;
  };
  customs_status?: string | null;
  customs_updated_at?: string | null;
  carrier_profile?: {
    full_name: string | null;
    phone: string | null;
  };
}

/* ─── Status config ─────────────────────────────────────────────────────── */
const STATUS_CFG: Record<string, { label: string; color: string; bg: string; progress: number }> = {
  pending:    { label: "Ожидает",     color: "text-yellow-700 dark:text-yellow-400", bg: "bg-yellow-100 dark:bg-yellow-900/40", progress: 10  },
  accepted:   { label: "Принята",     color: "text-blue-700 dark:text-blue-400",     bg: "bg-blue-100 dark:bg-blue-900/40",     progress: 30  },
  in_transit: { label: "В пути 🚛",   color: "text-purple-700 dark:text-purple-400", bg: "bg-purple-100 dark:bg-purple-900/40", progress: 65  },
  delivered:  { label: "Доставлено ✓",color: "text-green-700 dark:text-green-400",   bg: "bg-green-100 dark:bg-green-900/40",   progress: 100 },
  cancelled:  { label: "Отменена",    color: "text-red-700 dark:text-red-400",       bg: "bg-red-100 dark:bg-red-900/40",       progress: 0   },
};

const TIMELINE = [
  { key: "pending",    label: "Создана",   Icon: Package     },
  { key: "accepted",   label: "Принята",   Icon: CheckCircle },
  { key: "in_transit", label: "В пути",    Icon: Truck       },
  { key: "delivered",  label: "Доставлено",Icon: MapPin      },
];
const STATUS_ORDER = ["pending", "accepted", "in_transit", "delivered"];

/* ─── Customs ────────────────────────────────────────────────────────────── */
const CUSTOMS_STEPS = [
  { key: "at_pickup_customs",      label: "Таможня",    subLabel: "отправление" },
  { key: "customs_cleared_pickup", label: "Пройдено",   subLabel: "отправление" },
  { key: "at_destination_customs", label: "Таможня",    subLabel: "назначение"  },
  { key: "customs_cleared",        label: "Пройдено",   subLabel: "назначение"  },
];
const CUSTOMS_ORDER = ["at_pickup_customs", "customs_cleared_pickup", "at_destination_customs", "customs_cleared"];

const COUNTRY_FLAGS: Record<string, string> = {
  UZ: "🇺🇿", KZ: "🇰🇿", KG: "🇰🇬", TJ: "🇹🇯", TM: "🇹🇲",
  RU: "🇷🇺", TR: "🇹🇷", CN: "🇨🇳", AE: "🇦🇪", DE: "🇩🇪",
  PL: "🇵🇱", GE: "🇬🇪", AZ: "🇦🇿", IR: "🇮🇷", IN: "🇮🇳",
};

/* ─── Haversine (km) ─────────────────────────────────────────────────────── */
const haversineKm = (lat1: number, lon1: number, lat2: number, lon2: number): number => {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
    Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

/* ─── Geocode helper ────────────────────────────────────────────────────── */
const geocodeWithMapbox = async (address: string): Promise<{ lat: number; lng: number } | null> => {
  try {
    const encoded = encodeURIComponent(address);
    const res = await fetch(
      `https://api.mapbox.com/geocoding/v5/mapbox.places/${encoded}.json` +
      `?access_token=${MAPBOX_CONFIG.accessToken}` +
      `&language=ru&country=uz,kz,kg,tj,tm,ru,af&limit=1&types=place,address,poi,region`,
    );
    if (!res.ok) return null;
    const data = await res.json();
    const f = data.features?.[0];
    if (!f) return null;
    return { lng: f.center[0], lat: f.center[1] };
  } catch { return null; }
};

/* ─── Component ─────────────────────────────────────────────────────────── */
export const ClientTrackingPanel = ({ dealId }: { dealId: string }) => {
  const navigate = useNavigate();
  const [deal, setDeal] = useState<Deal | null>(null);
  const [loading, setLoading] = useState(true);
  const [pickupCoords,   setPickupCoords]   = useState<{ lat: number; lon: number } | undefined>();
  const [deliveryCoords, setDeliveryCoords] = useState<{ lat: number; lon: number } | undefined>();
  const [bottomOpen, setBottomOpen] = useState(true);

  // Stable memoized object so useClientTracking doesn't resubscribe on ticks
  const deliveryLatLng = useMemo(
    () => deliveryCoords ? { lat: deliveryCoords.lat, lng: deliveryCoords.lon } : null,
    [deliveryCoords],
  );
  const tracking = useClientTracking(dealId, deliveryLatLng);

  // Total route estimate (pickup → delivery straight-line * road factor)
  const totalRouteKm = useMemo(() => {
    if (!pickupCoords || !deliveryCoords) return null;
    return Math.round(haversineKm(pickupCoords.lat, pickupCoords.lon, deliveryCoords.lat, deliveryCoords.lon) * 1.3);
  }, [pickupCoords, deliveryCoords]);

  // ETA estimate in minutes assuming avg 60 km/h
  const totalEtaMin = useMemo(
    () => (totalRouteKm != null ? Math.round(totalRouteKm) : null),
    [totalRouteKm],
  );

  /* ── Fetch deal data ─────────────────────────────────────────────── */
  useEffect(() => {
    const fetchDeal = async () => {
      const { data, error } = await supabase
        .from("deals")
        .select(`*, order:orders!order_id(pickup_address, delivery_address, cargo_type, weight, is_international, is_adr, adr_class, is_cold_chain, cold_temp_min, cold_temp_max, pickup_country, delivery_country, incoterms), proof_photo_url, order_id, customs_status, customs_updated_at`)
        .eq("id", dealId)
        .single();

      if (error) { setLoading(false); return; }

      const dealData: Deal = { ...data, order: data.order, carrier_profile: undefined };

      if (data.carrier_id) {
        const { data: profile } = await supabase
          .from("profiles").select("full_name, phone")
          .eq("user_id", data.carrier_id).single();
        dealData.carrier_profile = profile || undefined;
      }

      setDeal(dealData);
      setLoading(false);

      if (dealData.order?.pickup_address)
        geocodeWithMapbox(dealData.order.pickup_address).then(c => {
          if (c) setPickupCoords({ lat: c.lat, lon: c.lng });
        });
      if (dealData.order?.delivery_address)
        geocodeWithMapbox(dealData.order.delivery_address).then(c => {
          if (c) setDeliveryCoords({ lat: c.lat, lon: c.lng });
        });
    };

    fetchDeal();

    const channel = supabase.channel(`deal-status-${dealId}`)
      .on("postgres_changes",
        { event: "UPDATE", schema: "public", table: "deals", filter: `id=eq.${dealId}` },
        (payload) => setDeal(prev => prev ? { ...prev, ...payload.new } : null),
      ).subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [dealId]);

  /* ── Loading ─────────────────────────────────────────────────────── */
  if (loading) {
    return (
      <div className="h-full flex flex-col items-center justify-center bg-background gap-4">
        <div className="relative">
          <div className="w-20 h-20 rounded-full bg-primary/10 flex items-center justify-center">
            <Truck className="w-10 h-10 text-primary" />
          </div>
          <Loader2 className="absolute -bottom-1 -right-1 w-7 h-7 animate-spin text-primary bg-background rounded-full p-0.5" />
        </div>
        <div className="text-center">
          <p className="font-semibold text-foreground">Загружаем трекинг</p>
          <p className="text-sm text-muted-foreground mt-1">Получаем данные о вашей доставке</p>
        </div>
      </div>
    );
  }

  if (!deal) {
    return (
      <div className="h-full flex items-center justify-center bg-background">
        <div className="text-center">
          <Package className="w-12 h-12 mx-auto text-muted-foreground/40 mb-3" />
          <p className="font-medium text-muted-foreground">Сделка не найдена</p>
          <Button variant="ghost" className="mt-4" onClick={() => navigate(-1)}>← Назад</Button>
        </div>
      </div>
    );
  }

  const cfg         = STATUS_CFG[deal.status] ?? STATUS_CFG.pending;
  const currentIdx  = STATUS_ORDER.indexOf(deal.status);
  const driverSt    = DRIVER_STATUS_LABELS[tracking.status];
  const isInTransit = deal.status === "in_transit";

  // Dynamic progress when in_transit + live distance available
  const progress = (() => {
    if (isInTransit && tracking.distKm != null)
      return Math.min(92, 30 + (1 - Math.min(tracking.distKm, 100) / 100) * 62);
    return cfg.progress;
  })();

  const fmtEta = (min: number) => {
    if (min < 60) return `~${Math.round(min)} мин`;
    return `~${Math.floor(min / 60)} ч ${Math.round(min % 60)} мин`;
  };

  const handleShare = () => {
    const url = window.location.href;
    if (navigator.share) navigator.share({ title: "Трекинг доставки", url });
    else navigator.clipboard.writeText(url).then(() => alert("Ссылка скопирована!"));
  };

  return (
    <div className="h-full flex flex-col relative overflow-hidden">

      {/* ══ TOP HEADER — sticky above map ════════════════════════════════ */}
      <div className="absolute top-0 left-0 right-0 z-[1100] px-3 pt-3 pb-2 flex items-center gap-2 pointer-events-none">
        {/* Back button */}
        <button
          onClick={() => navigate(-1)}
          className="pointer-events-auto w-10 h-10 rounded-full bg-white/95 dark:bg-zinc-800/95 backdrop-blur-md shadow-lg flex items-center justify-center border border-white/20 active:scale-95 transition-transform"
        >
          <ArrowLeft className="w-5 h-5 text-foreground" />
        </button>

        {/* Status pill */}
        <div className={`pointer-events-auto flex-1 h-10 rounded-full ${cfg.bg} backdrop-blur-md shadow-lg flex items-center justify-between px-4 border border-white/20`}>
          <span className={`text-sm font-semibold ${cfg.color}`}>{cfg.label}</span>
          {isInTransit && (
            <span className={`flex items-center gap-1.5 text-xs font-medium ${
              tracking.isOnline ? "text-green-600 dark:text-green-400" : "text-gray-500"
            }`}>
              <span className={`w-1.5 h-1.5 rounded-full ${tracking.isOnline ? "bg-green-500 animate-pulse" : "bg-gray-400"}`} />
              {tracking.isOnline ? "Онлайн" : "Офлайн"}
            </span>
          )}
        </div>

        {/* Share button */}
        <button
          onClick={handleShare}
          className="pointer-events-auto w-10 h-10 rounded-full bg-white/95 dark:bg-zinc-800/95 backdrop-blur-md shadow-lg flex items-center justify-center border border-white/20 active:scale-95 transition-transform"
        >
          <Share2 className="w-4 h-4 text-foreground" />
        </button>
      </div>

      {/* ══ MAP ═══════════════════════════════════════════════════════════ */}
      <div className="flex-1 relative">
        <LiveMap
          dealId={dealId}
          carrierName={deal.carrier_profile?.full_name || undefined}
          pickupCoords={pickupCoords}
          deliveryCoords={deliveryCoords}
          driverLocation={tracking.location}
          trackHistory={tracking.trackHistory}
          isOnline={tracking.isOnline}
          driverStatus={tracking.status}
          fullHeight
        />

        {/* ── Route/ETA bar — always visible when coords are loaded ── */}
        {(totalRouteKm != null || tracking.distKm != null || tracking.etaMinutes != null) && (
          <div className="absolute bottom-0 left-0 right-0 z-[900] px-3 pb-3 pointer-events-none">
            <div className="bg-white/95 dark:bg-zinc-900/95 backdrop-blur-xl rounded-2xl shadow-2xl border border-white/30 p-3 flex items-center justify-around gap-1">

              {/* ETA — real remaining (driver GPS) or total estimate */}
              <div className="flex items-center gap-2 flex-1 justify-center">
                <div className="w-8 h-8 rounded-xl bg-blue-100 dark:bg-blue-900/40 flex items-center justify-center shrink-0">
                  <Clock className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                </div>
                <div>
                  <p className="text-[10px] text-muted-foreground uppercase tracking-wide font-medium">ETA</p>
                  <p className="text-sm font-bold text-foreground leading-tight">
                    {tracking.etaMinutes != null
                      ? fmtEta(tracking.etaMinutes)
                      : totalEtaMin != null && totalEtaMin > 0
                        ? fmtEta(totalEtaMin)
                        : "—"}
                  </p>
                </div>
              </div>

              <div className="w-px h-8 bg-border shrink-0" />

              {/* Distance — remaining (driver GPS) or total route */}
              <div className="flex items-center gap-2 flex-1 justify-center">
                <div className="w-8 h-8 rounded-xl bg-purple-100 dark:bg-purple-900/40 flex items-center justify-center shrink-0">
                  <Navigation className="w-4 h-4 text-purple-600 dark:text-purple-400" />
                </div>
                <div>
                  <p className="text-[10px] text-muted-foreground uppercase tracking-wide font-medium">
                    {tracking.distKm != null ? "Осталось" : "Маршрут"}
                  </p>
                  <p className="text-sm font-bold text-foreground leading-tight">
                    {tracking.distKm != null
                      ? `${tracking.distKm.toFixed(1)} км`
                      : totalRouteKm != null && totalRouteKm > 0
                        ? `${totalRouteKm} км`
                        : "—"}
                  </p>
                </div>
              </div>

              {/* Speed — only when driving */}
              {tracking.location && tracking.location.speed > 0 && (
                <>
                  <div className="w-px h-8 bg-border shrink-0" />
                  <div className="flex items-center gap-2 flex-1 justify-center">
                    <div className="w-8 h-8 rounded-xl bg-green-100 dark:bg-green-900/40 flex items-center justify-center shrink-0">
                      <Truck className="w-4 h-4 text-green-600 dark:text-green-400" />
                    </div>
                    <div>
                      <p className="text-[10px] text-muted-foreground uppercase tracking-wide font-medium">Скорость</p>
                      <p className="text-sm font-bold text-foreground leading-tight">{tracking.location.speed} км/ч</p>
                    </div>
                  </div>
                </>
              )}

              {/* Waiting for GPS hint inside the bar */}
              {isInTransit && !tracking.location && (
                <>
                  <div className="w-px h-8 bg-border shrink-0" />
                  <div className="flex items-center gap-1.5 flex-1 justify-center">
                    <RefreshCw className="w-3.5 h-3.5 text-muted-foreground animate-spin shrink-0" />
                    <p className="text-[10px] text-muted-foreground font-medium leading-tight">GPS водителя…</p>
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </div>

      {/* ══ BOTTOM SHEET ════════════════════════════════════════════════ */}
      <div
        className="relative z-[1000] bg-background border-t border-border shadow-2xl flex-shrink-0 transition-all duration-300"
        style={{ maxHeight: bottomOpen ? "360px" : "80px" }}
      >
        {/* Drag handle / collapse toggle */}
        <button
          onClick={() => setBottomOpen(v => !v)}
          className="w-full flex flex-col items-center pt-2 pb-1 active:bg-muted/30 transition-colors"
        >
          <div className="w-10 h-1 rounded-full bg-muted-foreground/30 mb-1" />
          <div className="flex items-center gap-2 pb-1">
            <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
              {deal.order?.cargo_type ?? "Доставка"}
            </span>
            {bottomOpen
              ? <ChevronDown className="w-3 h-3 text-muted-foreground" />
              : <ChevronUp   className="w-3 h-3 text-muted-foreground" />
            }
          </div>
        </button>

        <div className="overflow-y-auto" style={{ maxHeight: bottomOpen ? "310px" : "0px", transition: "max-height 0.3s ease" }}>
          <div className="px-4 pb-5 space-y-4">

            {/* ── Progress bar + Timeline ─────────────────────────────── */}
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground font-medium">Прогресс доставки</span>
                <span className="font-bold text-foreground">{Math.round(progress)}%</span>
              </div>
              <Progress value={Math.round(progress)} className="h-2.5 rounded-full" />

              {/* Timeline steps */}
              <div className="flex items-center justify-between mt-1">
                {TIMELINE.map(({ key, label, Icon }, i) => {
                  const done    = currentIdx > i;
                  const active  = currentIdx === i;
                  return (
                    <div key={key} className="flex flex-col items-center gap-1 flex-1">
                      {/* Connector line */}
                      {i > 0 && (
                        <div className="absolute" style={{ display: "none" }} />
                      )}
                      <div className={`w-7 h-7 rounded-full flex items-center justify-center transition-colors ${
                        done   ? "bg-green-500 text-white shadow-sm" :
                        active ? "bg-primary text-primary-foreground shadow-md ring-2 ring-primary/30" :
                                 "bg-muted text-muted-foreground"
                      }`}>
                        <Icon className="w-3.5 h-3.5" />
                      </div>
                      <span className={`text-[10px] text-center font-medium leading-tight max-w-[54px] ${
                        done || active ? "text-foreground" : "text-muted-foreground"
                      }`}>{label}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* ── International route + Customs ───────────────────────── */}
            {deal.order?.is_international && (
              <div className="rounded-2xl border border-blue-200 dark:border-blue-800 overflow-hidden bg-blue-50/30 dark:bg-blue-950/10">
                {/* Header */}
                <div className="flex items-center gap-2 px-4 py-2.5 border-b border-blue-200/60 dark:border-blue-800/60">
                  <Globe className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                  <span className="text-sm font-semibold text-blue-700 dark:text-blue-300 flex-1">
                    Международная перевозка
                  </span>
                  {deal.order?.incoterms && (
                    <span className="text-[10px] font-bold bg-blue-600 text-white px-2 py-0.5 rounded-full">
                      {deal.order.incoterms}
                    </span>
                  )}
                </div>

                {/* Countries */}
                <div className="flex items-center gap-2 px-4 py-2 text-sm">
                  <span className="font-medium">
                    {COUNTRY_FLAGS[deal.order?.pickup_country ?? ""] ?? ""} {deal.order?.pickup_country ?? "?"}
                  </span>
                  <span className="text-muted-foreground text-xs">→</span>
                  <span className="font-medium">
                    {COUNTRY_FLAGS[deal.order?.delivery_country ?? ""] ?? ""} {deal.order?.delivery_country ?? "?"}
                  </span>
                </div>

                {/* Customs steps — only while in transit or delivered */}
                {(deal.status === "in_transit" || deal.status === "delivered") && (
                  <div className="px-4 py-3 border-t border-blue-200/60 dark:border-blue-800/60">
                    <p className="text-[10px] font-medium text-muted-foreground uppercase tracking-wide mb-2.5">
                      Таможенное оформление
                    </p>
                    <div className="flex items-start justify-between gap-1">
                      {CUSTOMS_STEPS.map(({ key, label, subLabel }, i) => {
                        const customsIdx = deal.customs_status
                          ? CUSTOMS_ORDER.indexOf(deal.customs_status)
                          : -1;
                        const done   = customsIdx > i;
                        const active = customsIdx === i;
                        return (
                          <div key={key} className="flex flex-col items-center gap-1 flex-1">
                            <div className={`w-6 h-6 rounded-full flex items-center justify-center text-[9px] font-bold transition-colors ${
                              done   ? "bg-green-500 text-white" :
                              active ? "bg-amber-500 text-white ring-2 ring-amber-300" :
                                       "bg-muted text-muted-foreground"
                            }`}>
                              {done ? "✓" : i + 1}
                            </div>
                            <span className={`text-[8px] text-center font-medium leading-tight max-w-[52px] ${
                              done || active ? "text-foreground" : "text-muted-foreground"
                            }`}>{label}</span>
                            <span className="text-[7px] text-center text-muted-foreground leading-tight max-w-[52px]">
                              {subLabel}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                    {!deal.customs_status && (
                      <p className="text-[10px] text-muted-foreground text-center mt-2 italic">
                        Статус таможни обновит перевозчик
                      </p>
                    )}
                    {deal.customs_updated_at && (
                      <p className="text-[9px] text-muted-foreground text-center mt-1">
                        Обновлено: {new Date(deal.customs_updated_at).toLocaleString("ru-RU", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}
                      </p>
                    )}
                  </div>
                )}

                {/* Special cargo badges */}
                {(deal.order?.is_adr || deal.order?.is_cold_chain) && (
                  <div className="px-4 py-2.5 border-t border-blue-200/60 dark:border-blue-800/60 flex flex-wrap gap-2">
                    {deal.order?.is_adr && (
                      <div className="flex items-center gap-1.5 bg-red-100 dark:bg-red-900/30 rounded-full px-2.5 py-1">
                        <AlertTriangle className="w-3 h-3 text-red-600 dark:text-red-400" />
                        <span className="text-[11px] font-semibold text-red-700 dark:text-red-300">
                          ADR {deal.order?.adr_class}
                        </span>
                      </div>
                    )}
                    {deal.order?.is_cold_chain && (
                      <div className="flex items-center gap-1.5 bg-cyan-100 dark:bg-cyan-900/30 rounded-full px-2.5 py-1">
                        <Thermometer className="w-3 h-3 text-cyan-600 dark:text-cyan-400" />
                        <span className="text-[11px] font-semibold text-cyan-700 dark:text-cyan-300">
                          {deal.order?.cold_temp_min}°C…{deal.order?.cold_temp_max}°C
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* ── Special cargo badges (domestic) ─────────────────────── */}
            {!deal.order?.is_international && (deal.order?.is_adr || deal.order?.is_cold_chain) && (
              <div className="flex flex-wrap gap-2">
                {deal.order?.is_adr && (
                  <div className="flex items-center gap-1.5 bg-red-100 dark:bg-red-900/30 rounded-xl px-3 py-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-red-600 dark:text-red-400" />
                    <span className="text-xs font-semibold text-red-700 dark:text-red-300">
                      ADR — Опасный груз {deal.order?.adr_class}
                    </span>
                  </div>
                )}
                {deal.order?.is_cold_chain && (
                  <div className="flex items-center gap-1.5 bg-cyan-100 dark:bg-cyan-900/30 rounded-xl px-3 py-1.5">
                    <Thermometer className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" />
                    <span className="text-xs font-semibold text-cyan-700 dark:text-cyan-300">
                      Cold Chain: {deal.order?.cold_temp_min}°C…{deal.order?.cold_temp_max}°C
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* ── Driver info ─────────────────────────────────────────── */}
            {deal.carrier_profile && (
              <div className="flex items-center gap-3 p-3 rounded-2xl bg-muted/40 border border-border">
                {/* Avatar */}
                <div className="relative shrink-0">
                  <div className="w-12 h-12 rounded-full bg-gradient-to-br from-primary/20 to-primary/10 flex items-center justify-center">
                    <Truck className="w-6 h-6 text-primary" />
                  </div>
                  {/* Online dot */}
                  {isInTransit && (
                    <div className={`absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full border-2 border-background ${
                      tracking.isOnline ? "bg-green-500" : "bg-gray-400"
                    }`} />
                  )}
                </div>

                {/* Name + status */}
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-sm text-foreground truncate">
                    {deal.carrier_profile.full_name ?? "Водитель"}
                  </p>
                  {isInTransit ? (
                    <div className="flex items-center gap-1.5 mt-0.5">
                      {tracking.isOnline
                        ? <><Wifi className="w-3 h-3 text-green-500" /><span className="text-xs text-green-600 dark:text-green-400 font-medium">Онлайн</span></>
                        : <><WifiOff className="w-3 h-3 text-gray-400" /><span className="text-xs text-muted-foreground">
                            {tracking.lastSeenAgo != null ? `${tracking.lastSeenAgo} сек. назад` : "Офлайн"}
                          </span></>
                      }
                      {tracking.status !== "idle" && (
                        <span className={`text-xs font-medium ml-1 ${driverSt.color}`}>
                          · {driverSt.ru}
                        </span>
                      )}
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground mt-0.5">Перевозчик</p>
                  )}
                </div>

                {/* Action buttons */}
                <div className="flex gap-2 shrink-0">
                  {deal.carrier_profile.phone && (
                    <a href={`tel:${deal.carrier_profile.phone}`}
                       className="w-10 h-10 rounded-full bg-green-100 dark:bg-green-900/40 flex items-center justify-center hover:bg-green-200 transition-colors"
                    >
                      <Phone className="w-4 h-4 text-green-600 dark:text-green-400" />
                    </a>
                  )}
                  <a href={`/deals/${dealId}/chat`}
                     className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center hover:bg-primary/20 transition-colors"
                  >
                    <MessageSquare className="w-4 h-4 text-primary" />
                  </a>
                </div>
              </div>
            )}

            {/* ── Route + Price ────────────────────────────────────────── */}
            <div className="rounded-2xl bg-muted/40 border border-border overflow-hidden">
              {/* Pickup */}
              <div className="flex items-start gap-3 px-4 py-3">
                <div className="mt-0.5 w-8 h-8 rounded-full bg-green-100 dark:bg-green-900/40 flex items-center justify-center shrink-0">
                  <Package className="w-4 h-4 text-green-600 dark:text-green-400" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-[10px] text-muted-foreground uppercase tracking-wide font-medium">Откуда</p>
                  <p className="text-sm font-medium text-foreground leading-snug mt-0.5 line-clamp-2">
                    {deal.order?.pickup_address ?? "—"}
                  </p>
                </div>
              </div>

              {/* Dashed line */}
              <div className="flex items-center gap-2 px-4">
                <div className="ml-4 border-l-2 border-dashed border-muted h-5" />
              </div>

              {/* Delivery */}
              <div className="flex items-start gap-3 px-4 py-3">
                <div className="mt-0.5 w-8 h-8 rounded-full bg-red-100 dark:bg-red-900/40 flex items-center justify-center shrink-0">
                  <MapPin className="w-4 h-4 text-red-600 dark:text-red-400" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-[10px] text-muted-foreground uppercase tracking-wide font-medium">Куда</p>
                  <p className="text-sm font-medium text-foreground leading-snug mt-0.5 line-clamp-2">
                    {deal.order?.delivery_address ?? "—"}
                  </p>
                </div>
              </div>

              {/* Divider + Price */}
              <div className="border-t border-border flex items-center justify-between px-4 py-3">
                <div className="flex items-center gap-1.5 text-muted-foreground">
                  <Banknote className="w-4 h-4" />
                  <span className="text-xs font-medium">Стоимость</span>
                </div>
                <span className="text-base font-bold text-foreground">
                  {deal.agreed_price.toLocaleString("ru-RU")} ₽
                </span>
              </div>
            </div>

            {/* ── Delivery proof photo ────────────────────────────────── */}
            {(deal.proof_photo_url || deal.status === "delivered") && (
              <div className={`rounded-2xl overflow-hidden border ${
                deal.proof_photo_url
                  ? "border-green-200 dark:border-green-800"
                  : "border-border"
              }`}>
                <div className={`flex items-center gap-2 px-4 py-3 border-b border-inherit ${
                  deal.proof_photo_url
                    ? "bg-green-50/60 dark:bg-green-900/10"
                    : "bg-muted/40"
                }`}>
                  <Camera className={`w-4 h-4 shrink-0 ${deal.proof_photo_url ? "text-green-600 dark:text-green-400" : "text-muted-foreground"}`} />
                  <span className="text-sm font-semibold flex-1">Фото подтверждение</span>
                  {deal.proof_photo_url && (
                    <a
                      href={deal.proof_photo_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-7 h-7 rounded-full bg-muted hover:bg-muted/70 flex items-center justify-center transition-colors"
                    >
                      <ExternalLink className="w-3 h-3 text-muted-foreground" />
                    </a>
                  )}
                </div>

                {deal.proof_photo_url ? (
                  <a href={deal.proof_photo_url} target="_blank" rel="noopener noreferrer">
                    <img
                      src={deal.proof_photo_url}
                      alt="Фото доставки"
                      className="w-full object-cover max-h-52"
                    />
                  </a>
                ) : (
                  <div className="px-4 py-5 flex items-center gap-3 text-muted-foreground">
                    <Camera className="w-5 h-5 shrink-0 opacity-40" />
                    <p className="text-xs">Ожидаем фото подтверждение от водителя…</p>
                  </div>
                )}
              </div>
            )}

            {/* ── Deal documents (client read-only view) ─────────────── */}
            {deal.order_id && (
              <DealDocuments orderId={deal.order_id} role="client" />
            )}

          </div>
        </div>
      </div>
    </div>
  );
};
