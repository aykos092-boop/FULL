/**
 * LiveMap — pure display component.
 * Receives driver location & track history from parent (useClientTracking).
 * No internal Supabase subscription — all data flows via props.
 *
 * fullHeight mode: single stable DOM structure, no conditional returns that
 * would unmount the map container and break Leaflet.
 */
import { useEffect, useRef, useMemo } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Navigation, MapPin, Route, Clock } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useLanguage } from "@/contexts/LanguageContext";
import { MAPBOX_CONFIG } from "@/config/mapbox";
import type { LocationPayload } from "@/hooks/useDriverTracking";
import { DRIVER_STATUS_LABELS } from "@/hooks/useDriverTracking";

interface LiveMapProps {
  dealId: string;
  carrierName?: string;
  pickupCoords?:   { lat: number; lon: number };
  deliveryCoords?: { lat: number; lon: number };
  /** Live driver position broadcast by useClientTracking */
  driverLocation?: LocationPayload | null;
  /** Last 50 positions for trail polyline */
  trackHistory?:   LocationPayload[];
  /** Whether the driver is currently online (received update < 30 s ago) */
  isOnline?:       boolean;
  /** Driver status: "driving" | "loading" | "resting" | … */
  driverStatus?:   string;
  /** Fill 100% of parent height instead of fixed 350px */
  fullHeight?:     boolean;
}

/* ── Haversine for display only ─────────────────────────────────────────── */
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

const fmtTime = (km: number): string => {
  const h = Math.floor(km / 60);
  const m = Math.round(km % 60);
  if (h === 0) return `${m} мин`;
  if (m === 0) return `${h} ч`;
  return `${h} ч ${m} мин`;
};

/* ── Mapbox Streets tile URL ─────────────────────────────────────────────── */
const MAPBOX_TILE_URL =
  `https://api.mapbox.com/styles/v1/mapbox/streets-v12/tiles/{z}/{x}/{y}` +
  `?access_token=${MAPBOX_CONFIG.accessToken}`;

export const LiveMap = ({
  dealId: _dealId,
  carrierName,
  pickupCoords,
  deliveryCoords,
  driverLocation,
  trackHistory = [],
  isOnline,
  driverStatus = "idle",
  fullHeight = false,
}: LiveMapProps) => {
  const { t } = useLanguage();
  const mapRef          = useRef<L.Map | null>(null);
  const mapContainerRef = useRef<HTMLDivElement>(null);

  /* ── Route info (distance + ETA from driver to destination) ─────────────── */
  const routeInfo = useMemo(() => {
    if (!driverLocation || !deliveryCoords) return null;
    const d = haversineKm(driverLocation.lat, driverLocation.lng, deliveryCoords.lat, deliveryCoords.lon);
    const roadFactor = 1.3;
    return {
      remainingKm: Math.round(d * roadFactor),
      eta:         fmtTime(d * roadFactor),
      speedKmh:    driverLocation.speed,
    };
  }, [driverLocation, deliveryCoords]);

  /* ── Build / update Leaflet map ──────────────────────────────────────────── */
  useEffect(() => {
    if (!mapContainerRef.current) return;

    // Init map once
    if (!mapRef.current) {
      const map = L.map(mapContainerRef.current, {
        zoomControl:        true,
        scrollWheelZoom:    true,
        attributionControl: false,
      }).setView([41.3, 64.5], 10);

      mapRef.current = map;

      L.tileLayer(MAPBOX_TILE_URL, {
        maxZoom:    19,
        tileSize:   512,
        zoomOffset: -1,
      }).addTo(map);

      setTimeout(() => map.invalidateSize(), 150);
    }

    const map = mapRef.current;

    // Clear previous markers/polylines (keep tile layer)
    map.eachLayer(layer => {
      if (
        layer instanceof L.Marker ||
        layer instanceof L.Polyline ||
        layer instanceof L.CircleMarker
      ) {
        map.removeLayer(layer);
      }
    });

    /* ── Pickup marker ──────────────────────────────────────────────── */
    if (pickupCoords) {
      L.marker([pickupCoords.lat, pickupCoords.lon], {
        icon: L.divIcon({
          className: "",
          html: `<div style="
            width:36px;height:36px;
            background:linear-gradient(135deg,#34c759,#30d158);
            border-radius:50%;display:flex;align-items:center;justify-content:center;
            box-shadow:0 4px 15px rgba(52,199,89,.4);border:3px solid white;font-size:16px;
          ">📦</div>`,
          iconSize: [36, 36], iconAnchor: [18, 18],
        }),
      }).addTo(map);
    }

    /* ── Delivery marker ────────────────────────────────────────────── */
    if (deliveryCoords) {
      L.marker([deliveryCoords.lat, deliveryCoords.lon], {
        icon: L.divIcon({
          className: "",
          html: `<div style="
            width:36px;height:36px;
            background:linear-gradient(135deg,#ff3b30,#ff453a);
            border-radius:50%;display:flex;align-items:center;justify-content:center;
            box-shadow:0 4px 15px rgba(255,59,48,.4);border:3px solid white;font-size:16px;
          ">🏁</div>`,
          iconSize: [36, 36], iconAnchor: [18, 18],
        }),
      }).addTo(map);
    }

    /* ── Planned route Bézier curve ─────────────────────────────────── */
    if (pickupCoords && deliveryCoords) {
      const pts: L.LatLngExpression[] = [];
      const STEPS = 50;
      const mLat  = (pickupCoords.lat + deliveryCoords.lat) / 2;
      const mLon  = (pickupCoords.lon + deliveryCoords.lon) / 2;
      const off   = Math.abs(pickupCoords.lon - deliveryCoords.lon) * 0.08;
      for (let i = 0; i <= STEPS; i++) {
        const u = i / STEPS;
        const lat = (1 - u) ** 2 * pickupCoords.lat + 2 * (1 - u) * u * (mLat + off) + u ** 2 * deliveryCoords.lat;
        const lon = (1 - u) ** 2 * pickupCoords.lon + 2 * (1 - u) * u * mLon           + u ** 2 * deliveryCoords.lon;
        pts.push([lat, lon]);
      }
      // Glow shadow
      L.polyline(pts, { color: "#007AFF", weight: 10, opacity: 0.12, lineCap: "round", lineJoin: "round" }).addTo(map);
      // Solid bright route line
      L.polyline(pts, { color: "#007AFF", weight: 5,  opacity: 0.85, lineCap: "round", lineJoin: "round" }).addTo(map);
      // White dash overlay for direction feel
      L.polyline(pts, { color: "#fff",    weight: 2,  opacity: 0.5,  lineCap: "round", lineJoin: "round", dashArray: "1, 14" }).addTo(map);
    }

    /* ── Traveled path from trackHistory ────────────────────────────── */
    if (trackHistory.length > 1) {
      L.polyline(
        trackHistory.map(p => [p.lat, p.lng] as L.LatLngExpression),
        { color: "#34c759", weight: 4, opacity: 0.9, lineCap: "round", lineJoin: "round" },
      ).addTo(map);
    }

    /* ── Driver marker — online (animated pulse) or offline (grayed) ─── */
    if (driverLocation) {
      const heading = driverLocation.heading ?? 0;
      const online  = isOnline !== false; // treat undefined as online

      const markerHtml = online
        // Online: blue pulsing truck
        ? `<div style="position:relative;width:48px;height:48px;">
            <div style="
              position:absolute;top:50%;left:50%;
              transform:translate(-50%,-50%) rotate(${heading}deg);
              width:48px;height:48px;
              background:linear-gradient(135deg,#007AFF,#0051D5);
              border-radius:50%;display:flex;align-items:center;justify-content:center;
              box-shadow:0 4px 20px rgba(0,122,255,.5);border:4px solid white;font-size:22px;
              animation:driverPulse 2s ease-in-out infinite;
            ">🚛</div>
            <div style="
              position:absolute;bottom:-28px;left:50%;transform:translateX(-50%);
              background:rgba(255,255,255,.95);backdrop-filter:blur(10px);
              padding:4px 10px;border-radius:8px;font-size:11px;font-weight:600;
              color:#1d1d1f;white-space:nowrap;box-shadow:0 2px 10px rgba(0,0,0,.1);
            ">${carrierName ?? "Водитель"}</div>
           </div>`
        // Offline: gray truck + "Офлайн" badge
        : `<div style="position:relative;width:48px;height:48px;">
            <div style="
              position:absolute;top:50%;left:50%;
              transform:translate(-50%,-50%) rotate(${heading}deg);
              width:48px;height:48px;
              background:linear-gradient(135deg,#8e8e93,#636366);
              border-radius:50%;display:flex;align-items:center;justify-content:center;
              box-shadow:0 4px 12px rgba(0,0,0,.25);border:4px solid white;font-size:22px;
              opacity:0.8;
            ">🚛</div>
            <div style="
              position:absolute;bottom:-28px;left:50%;transform:translateX(-50%);
              background:rgba(255,255,255,.9);backdrop-filter:blur(10px);
              padding:4px 10px;border-radius:8px;font-size:10px;font-weight:600;
              color:#636366;white-space:nowrap;box-shadow:0 2px 8px rgba(0,0,0,.1);
              display:flex;align-items:center;gap:4px;
            "><span style="width:6px;height:6px;border-radius:50%;background:#8e8e93;display:inline-block;"></span>Офлайн</div>
           </div>`;

      L.marker([driverLocation.lat, driverLocation.lng], {
        icon: L.divIcon({
          className:  "",
          html:       markerHtml,
          iconSize:   [48, 76],
          iconAnchor: [24, 24],
        }),
        zIndexOffset: 1000,
      }).addTo(map);
    }

    /* ── Fit bounds to show all key points ──────────────────────────── */
    const all: L.LatLngExpression[] = [];
    if (pickupCoords)   all.push([pickupCoords.lat,   pickupCoords.lon]);
    if (deliveryCoords) all.push([deliveryCoords.lat, deliveryCoords.lon]);
    if (driverLocation) all.push([driverLocation.lat, driverLocation.lng]);

    if (all.length > 0) {
      map.fitBounds(L.latLngBounds(all), { padding: [60, 60] });
      setTimeout(() => map.invalidateSize(), 150);
    }
  }, [driverLocation, trackHistory, pickupCoords, deliveryCoords, carrierName, isOnline]);

  /* ── Cleanup on unmount ───────────────────────────────────────────────── */
  useEffect(() => {
    return () => {
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, []);

  const statusInfo = DRIVER_STATUS_LABELS[driverStatus as keyof typeof DRIVER_STATUS_LABELS];

  /* ── Shared pulse CSS ─────────────────────────────────────────────────── */
  const pulseCSS = (
    <style>{`
      @keyframes driverPulse {
        0%, 100% { box-shadow: 0 4px 20px rgba(0,122,255,.5); }
        50%       { box-shadow: 0 4px 30px rgba(0,122,255,.7), 0 0 0 8px rgba(0,122,255,.1); }
      }
      .leaflet-control-zoom {
        border: none !important;
        border-radius: 12px !important;
        overflow: hidden;
        box-shadow: 0 2px 10px rgba(0,0,0,.1) !important;
      }
      .leaflet-control-zoom a {
        background: rgba(255,255,255,.95) !important;
        backdrop-filter: blur(10px);
        color: #1d1d1f !important;
        border: none !important;
        width: 36px !important;
        height: 36px !important;
        line-height: 36px !important;
      }
    `}</style>
  );

  /* ══ FULLHEIGHT MODE — stable single DOM structure, never early-returns ══ */
  if (fullHeight) {
    return (
      <div className="relative w-full h-full">
        {/* Map canvas — always rendered, never unmounted */}
        <div ref={mapContainerRef} style={{ width: "100%", height: "100%", zIndex: 0 }} />
        {/* Status pills and overlays are handled by ClientTrackingPanel — no duplicates here */}
        {pulseCSS}
      </div>
    );
  }

  /* ══ DEFAULT CARD MODE (used on other pages) ════════════════════════════ */

  if (!driverLocation) {
    return (
      <Card className="glass-card overflow-hidden">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm flex items-center gap-2">
            <Navigation className="w-4 h-4" />
            {t("map.liveTracking")}
          </CardTitle>
        </CardHeader>
        <CardContent className="text-center py-8 text-muted-foreground">
          <div className="w-16 h-16 rounded-full bg-muted/50 flex items-center justify-center mx-auto mb-4">
            <MapPin className="w-8 h-8 opacity-50" />
          </div>
          <p className="font-medium">{t("map.driverLocation")}</p>
          <p className="text-xs mt-1 opacity-70">Ожидаем GPS водителя…</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="glass-card overflow-hidden">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm flex items-center gap-2">
          <Navigation className="w-4 h-4 text-primary" />
          {t("map.liveTracking")}
          <Badge
            variant="outline"
            className={`ml-auto gap-1 ${
              isOnline
                ? "bg-driver/10 text-driver border-driver/20"
                : "bg-muted text-muted-foreground border-muted-foreground/30"
            }`}
          >
            <div className={`w-2 h-2 rounded-full ${isOnline ? "bg-driver animate-pulse" : "bg-gray-400"}`} />
            {isOnline ? "Live" : "Офлайн"}
          </Badge>
        </CardTitle>
      </CardHeader>

      <CardContent className="p-0 relative">
        {routeInfo && (
          <div className="absolute top-4 left-4 right-4 z-[1000] pointer-events-none">
            <div className="glass-card flex items-center justify-between gap-3 p-3">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-primary to-primary/80 flex items-center justify-center text-primary-foreground">
                  <Route className="w-4 h-4" />
                </div>
                <div>
                  <p className="text-[10px] text-muted-foreground uppercase tracking-wide">{t("calculator.distance")}</p>
                  <p className="text-sm font-bold">{routeInfo.remainingKm} {t("common.km")}</p>
                </div>
              </div>
              <div className="h-8 w-px bg-border/50" />
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-driver to-driver/80 flex items-center justify-center text-driver-foreground">
                  <Clock className="w-4 h-4" />
                </div>
                <div>
                  <p className="text-[10px] text-muted-foreground uppercase tracking-wide">{t("map.estimatedArrival")}</p>
                  <p className="text-sm font-bold">~{routeInfo.eta}</p>
                </div>
              </div>
              {routeInfo.speedKmh > 0 && (
                <>
                  <div className="h-8 w-px bg-border/50" />
                  <div className="text-center">
                    <p className="text-[10px] text-muted-foreground uppercase tracking-wide">Скорость</p>
                    <p className="text-sm font-bold">{routeInfo.speedKmh} км/ч</p>
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        <div ref={mapContainerRef} className="w-full h-[350px]" style={{ zIndex: 0 }} />

        <div className="absolute bottom-4 left-4 right-4 z-[1000] pointer-events-none">
          <div className="glass-card flex items-center gap-3 p-3">
            <div className="w-10 h-10 rounded-full bg-gradient-to-br from-primary to-primary/80 flex items-center justify-center text-xl">
              🚛
            </div>
            <div className="flex-1">
              <p className="font-semibold text-sm">{carrierName ?? t("role.carrier")}</p>
              <p className={`text-xs ${statusInfo?.color ?? "text-muted-foreground"}`}>
                {statusInfo?.ru ?? t("orders.status.in_progress")}
                {driverLocation.timestamp
                  ? ` • ${new Date(driverLocation.timestamp).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })}`
                  : ""}
              </p>
            </div>
            <div className="text-right">
              <p className="text-xs text-muted-foreground">{t("map.driverLocation")}</p>
              <p className="text-xs font-mono opacity-70">
                {driverLocation.lat.toFixed(4)}, {driverLocation.lng.toFixed(4)}
              </p>
            </div>
          </div>
        </div>

        {pulseCSS}
      </CardContent>
    </Card>
  );
};
