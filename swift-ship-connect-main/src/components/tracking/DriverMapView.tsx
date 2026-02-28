import { useEffect, useState, useRef, useCallback } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import {
  Loader2, Navigation, MapPin, Route, Clock,
  ChevronRight, Locate, AlertCircle, RefreshCw,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/contexts/LanguageContext";
import { useFirebaseAuth } from "@/contexts/FirebaseAuthContext";
import { useDriverTracking } from "@/hooks/useDriverTracking";
import { getMapboxTileUrl } from "@/config/mapbox";
import { supabase } from "@/integrations/supabase/client";

interface RouteStep {
  instruction: string;
  distance: { text: string; value: number };
  duration: { text: string; value: number };
  startLocation: { lat: number; lng: number };
  endLocation:   { lat: number; lng: number };
  maneuver?: string;
}

interface RouteData {
  distance: { text: string; value: number };
  duration: { text: string; value: number };
  points:   { lat: number; lng: number }[];
  steps:    RouteStep[];
  bounds:   { northeast: { lat: number; lng: number }; southwest: { lat: number; lng: number } };
}

interface Coords { lat: number; lng: number; }

interface DriverMapViewProps {
  dealId:          string;
  pickupAddress?:  string;
  deliveryAddress?: string;
  pickupCoords?:   { lat: number; lon: number };
  deliveryCoords?: { lat: number; lon: number };
  onLocationUpdate?: (position: GeolocationPosition) => void;
}

/* ── Pulse CSS (driver marker) ─────────────────────────────────────────── */
const PULSE_CSS = `
  @keyframes driverPulse {
    0%   { transform:translate(-50%,-50%) scale(1); opacity:.7; }
    100% { transform:translate(-50%,-50%) scale(2.4); opacity:0; }
  }
`;

/* ── Icon helpers ──────────────────────────────────────────────────────── */
const pickupIcon = () => L.divIcon({
  className: "",
  html: `<div style="
    width:44px;height:44px;border-radius:50%;
    background:linear-gradient(135deg,#34c759,#30d158);
    border:3px solid #fff;box-shadow:0 4px 15px rgba(52,199,89,.4);
    display:flex;align-items:center;justify-content:center;font-size:20px;
  ">📦</div>`,
  iconSize: [44, 44], iconAnchor: [22, 22],
});

const deliveryIcon = () => L.divIcon({
  className: "",
  html: `<div style="
    width:44px;height:44px;border-radius:50%;
    background:linear-gradient(135deg,#ff3b30,#ff453a);
    border:3px solid #fff;box-shadow:0 4px 15px rgba(255,59,48,.4);
    display:flex;align-items:center;justify-content:center;font-size:20px;
  ">🏁</div>`,
  iconSize: [44, 44], iconAnchor: [22, 22],
});

const driverIcon = (name?: string) => L.divIcon({
  className: "",
  html: `
    <div style="position:relative;width:60px;height:60px;">
      <div style="
        position:absolute;top:50%;left:50%;
        width:60px;height:60px;border-radius:50%;
        background:rgba(0,122,255,.25);
        animation:driverPulse 1.8s ease-out infinite;
      "></div>
      <div style="
        position:absolute;top:50%;left:50%;
        transform:translate(-50%,-50%);
        width:46px;height:46px;border-radius:50%;
        background:linear-gradient(135deg,#007AFF,#0051D5);
        border:3px solid #fff;
        box-shadow:0 4px 20px rgba(0,122,255,.45);
        display:flex;align-items:center;justify-content:center;font-size:22px;
      ">🚛</div>
      ${name ? `<div style="
        position:absolute;top:-22px;left:50%;transform:translateX(-50%);
        background:rgba(0,0,0,.72);color:#fff;border-radius:8px;
        font-size:10px;padding:2px 7px;white-space:nowrap;font-weight:600;
      ">${name}</div>` : ""}
    </div>`,
  iconSize: [60, 60], iconAnchor: [30, 30],
});

/* ── Haversine (km) ────────────────────────────────────────────────────── */
function distKm(lat1: number, lon1: number, lat2: number, lon2: number) {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat/2)**2 + Math.cos(lat1*Math.PI/180)*Math.cos(lat2*Math.PI/180)*Math.sin(dLon/2)**2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
}

/* ════════════════════════════════════════════════════════════════════════ */
export const DriverMapView = ({
  dealId,
  pickupAddress,
  deliveryAddress,
  pickupCoords:  initialPickup,
  deliveryCoords: initialDelivery,
  onLocationUpdate,
}: DriverMapViewProps) => {
  const { t } = useLanguage();
  const { user } = useFirebaseAuth();

  const [pickup,   setPickup]   = useState<Coords | null>(
    initialPickup ? { lat: initialPickup.lat, lng: initialPickup.lon } : null,
  );
  const [delivery, setDelivery] = useState<Coords | null>(
    initialDelivery ? { lat: initialDelivery.lat, lng: initialDelivery.lon } : null,
  );
  const [routeData,    setRouteData]    = useState<RouteData | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [mapReady,     setMapReady]     = useState(false);
  const [stepIdx,      setStepIdx]      = useState(0);
  const [routeError,   setRouteError]   = useState<string | null>(null);

  const mapRef         = useRef<L.Map | null>(null);
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const driverMarkRef  = useRef<L.Marker | null>(null);
  const routeLayersRef = useRef<L.Layer[]>([]);

  /* ── useDriverTracking — broadcasts to Realtime + vehicle_locations ── */
  const {
    isTracking, startTracking, stopTracking, lastLocation, error: gpsError,
  } = useDriverTracking(dealId, user?.uid ?? user?.id);

  /* ── Geocode (Mapbox) ─────────────────────────────────────────────── */
  const geocode = useCallback(async (address: string): Promise<Coords | null> => {
    try {
      const { data, error } = await supabase.functions.invoke("geocode", { body: { address } });
      if (error || data?.error) return null;
      return { lat: data.lat, lng: data.lng };
    } catch { return null; }
  }, []);

  useEffect(() => {
    if (!pickup   && pickupAddress)   geocode(pickupAddress).then(c => c && setPickup(c));
    if (!delivery && deliveryAddress) geocode(deliveryAddress).then(c => c && setDelivery(c));
  }, [pickupAddress, deliveryAddress, pickup, delivery, geocode]);

  /* ── Fetch Google Directions route ────────────────────────────────── */
  const fetchRoute = useCallback(async (origin: Coords) => {
    if (!delivery) return;
    setRouteLoading(true);
    setRouteError(null);
    try {
      const { data, error: fnErr } = await supabase.functions.invoke("google-directions", {
        body: { origin, destination: delivery },
      });
      if (fnErr || data?.error) { setRouteError(data?.error ?? "Route error"); return; }
      setRouteData(data);
    } catch (e) {
      setRouteError(e instanceof Error ? e.message : "Failed to load route");
    } finally {
      setRouteLoading(false);
    }
  }, [delivery]);

  /* Trigger route fetch once we have driver position */
  useEffect(() => {
    if (lastLocation && delivery && !routeData) {
      fetchRoute({ lat: lastLocation.lat, lng: lastLocation.lng });
    }
  }, [lastLocation, delivery, routeData, fetchRoute]);

  /* ── Map initialisation ───────────────────────────────────────────── */
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    mapRef.current = L.map(mapContainerRef.current, {
      zoomControl: false,
      attributionControl: false,
    }).setView([41.3, 64.5], 6);

    /* Mapbox Streets — same style as LiveMap / ClientTrackingPanel */
    L.tileLayer(getMapboxTileUrl("streets"), {
      maxZoom:    19,
      tileSize:   512,
      zoomOffset: -1,
    }).addTo(mapRef.current);

    /* Zoom in top-right */
    L.control.zoom({ position: "topright" }).addTo(mapRef.current);

    setMapReady(true);
    return () => {
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, []);

  /* ── Update map when data changes ─────────────────────────────────── */
  useEffect(() => {
    if (!mapReady || !mapRef.current) return;
    const map = mapRef.current;

    /* Remove old route layers */
    routeLayersRef.current.forEach(l => map.removeLayer(l));
    routeLayersRef.current = [];

    /* Route from Google Directions */
    if (routeData?.points?.length) {
      const pts = routeData.points.map(p => [p.lat, p.lng] as L.LatLngExpression);
      const glow = L.polyline(pts, { color: "#007AFF", weight: 10, opacity: 0.12, lineCap: "round", lineJoin: "round" }).addTo(map);
      const main = L.polyline(pts, { color: "#007AFF", weight: 5,  opacity: 0.85, lineCap: "round", lineJoin: "round" }).addTo(map);
      const dash = L.polyline(pts, { color: "#fff",    weight: 2,  opacity: 0.5,  lineCap: "round", lineJoin: "round", dashArray: "1, 14" }).addTo(map);
      routeLayersRef.current = [glow, main, dash];

      if (routeData.bounds) {
        map.fitBounds([
          [routeData.bounds.southwest.lat, routeData.bounds.southwest.lng],
          [routeData.bounds.northeast.lat, routeData.bounds.northeast.lng],
        ], { padding: [60, 60] });
      }
    }

    /* Pickup marker */
    if (pickup) L.marker([pickup.lat, pickup.lng], { icon: pickupIcon(), zIndexOffset: 500 }).addTo(map);

    /* Delivery marker */
    if (delivery) L.marker([delivery.lat, delivery.lng], { icon: deliveryIcon(), zIndexOffset: 500 }).addTo(map);

    /* Driver marker */
    if (lastLocation) {
      const latlng: L.LatLngExpression = [lastLocation.lat, lastLocation.lng];
      if (driverMarkRef.current) {
        driverMarkRef.current.setLatLng(latlng);
      } else {
        driverMarkRef.current = L.marker(latlng, {
          icon: driverIcon(user?.user_metadata?.full_name ?? "Я"),
          zIndexOffset: 1000,
        }).addTo(map);
      }
    }

    /* Fit to markers if no route yet */
    if (!routeData) {
      const pts: L.LatLngExpression[] = [];
      if (pickup)       pts.push([pickup.lat, pickup.lng]);
      if (delivery)     pts.push([delivery.lat, delivery.lng]);
      if (lastLocation) pts.push([lastLocation.lat, lastLocation.lng]);
      if (pts.length > 1) map.fitBounds(L.latLngBounds(pts), { padding: [60, 60] });
    }
  }, [mapReady, lastLocation, routeData, pickup, delivery, user]);

  /* Forward geolocation position for parent callback */
  useEffect(() => {
    if (lastLocation && onLocationUpdate) {
      // Convert LocationPayload back to GeolocationPosition-like for compat
      onLocationUpdate({
        coords: {
          latitude: lastLocation.lat, longitude: lastLocation.lng,
          speed: lastLocation.speed / 3.6, heading: lastLocation.heading,
          accuracy: lastLocation.accuracy, altitude: null, altitudeAccuracy: null,
        },
        timestamp: lastLocation.timestamp,
      } as GeolocationPosition);
    }
  }, [lastLocation, onLocationUpdate]);

  /* ── Navigation step tracking ─────────────────────────────────────── */
  useEffect(() => {
    if (!lastLocation || !routeData?.steps) return;
    const next = routeData.steps.findIndex((step, i) =>
      i > stepIdx &&
      distKm(lastLocation.lat, lastLocation.lng, step.endLocation.lat, step.endLocation.lng) > 0.05,
    );
    if (next > stepIdx) setStepIdx(next);
  }, [lastLocation, routeData, stepIdx]);

  /* ── Center on driver ─────────────────────────────────────────────── */
  const centerOnDriver = () => {
    if (mapRef.current && lastLocation) {
      mapRef.current.setView([lastLocation.lat, lastLocation.lng], 15, { animate: true });
    }
  };

  const currentStep = routeData?.steps?.[stepIdx];
  const nextStep    = routeData?.steps?.[stepIdx + 1];

  /* ══════════════════════ RENDER ═══════════════════════════════════════ */
  return (
    <div className="flex flex-col h-full">

      {/* ── Navigation header ──────────────────────────────────────── */}
      <div className="shrink-0 p-4 bg-background/95 backdrop-blur-xl border-b border-border space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-primary flex items-center justify-center shadow-lg">
              <Navigation className="w-5 h-5 text-primary-foreground" />
            </div>
            <div>
              <h3 className="font-semibold text-sm">{t("map.liveTracking")}</h3>
              {routeData && (
                <p className="text-xs text-muted-foreground">
                  {routeData.distance?.text} · {routeData.duration?.text}
                </p>
              )}
            </div>
          </div>

          <Badge variant="outline" className={isTracking
            ? "bg-green-50 dark:bg-green-900/30 text-green-700 dark:text-green-400 border-green-300"
            : "text-muted-foreground"
          }>
            {isTracking ? (
              <><span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse mr-1.5 inline-block" />Live</>
            ) : "Офлайн"}
          </Badge>
        </div>

        {/* Current step */}
        {currentStep && (
          <div className="rounded-xl bg-primary/5 border border-primary/10 p-3 flex items-start gap-3">
            <div className="w-8 h-8 rounded-lg bg-primary flex items-center justify-center shrink-0">
              <ChevronRight className="w-4 h-4 text-primary-foreground" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="font-medium text-sm leading-snug">{currentStep.instruction}</p>
              <p className="text-xs text-muted-foreground mt-0.5">
                {currentStep.distance?.text} · {currentStep.duration?.text}
              </p>
            </div>
          </div>
        )}

        {nextStep && (
          <p className="text-xs text-muted-foreground pl-11 truncate">
            Затем: {nextStep.instruction}
          </p>
        )}
      </div>

      {/* ── Map ────────────────────────────────────────────────────── */}
      <div className="flex-1 relative min-h-[260px]">
        <div ref={mapContainerRef} className="absolute inset-0" />

        {/* Pulse CSS */}
        <style>{PULSE_CSS}</style>

        {/* Loading */}
        {routeLoading && (
          <div className="absolute inset-0 bg-background/70 backdrop-blur-sm flex items-center justify-center z-[500]">
            <div className="text-center">
              <Loader2 className="w-8 h-8 animate-spin mx-auto text-primary" />
              <p className="text-sm text-muted-foreground mt-2">Построение маршрута…</p>
            </div>
          </div>
        )}

        {/* GPS / route error */}
        {(gpsError || routeError) && (
          <div className="absolute top-3 left-3 right-3 z-[500]">
            <div className="bg-destructive/10 backdrop-blur border border-destructive/20 rounded-xl p-3 flex items-center gap-2 text-destructive">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <p className="text-xs font-medium">{gpsError || routeError}</p>
              {gpsError && isTracking && (
                <RefreshCw className="w-3.5 h-3.5 ml-auto animate-spin opacity-60" />
              )}
            </div>
          </div>
        )}

        {/* Center button */}
        {lastLocation && (
          <button
            onClick={centerOnDriver}
            className="absolute bottom-4 right-4 z-[500] w-10 h-10 rounded-full bg-white/95 dark:bg-zinc-800/95 backdrop-blur-md shadow-lg border border-white/20 flex items-center justify-center active:scale-95 transition-transform"
          >
            <Locate className="w-4 h-4 text-foreground" />
          </button>
        )}
      </div>

      {/* ── Bottom controls ─────────────────────────────────────────── */}
      <div className="shrink-0 px-4 py-3 bg-background/95 backdrop-blur-xl border-t border-border">
        <div className="flex items-center gap-3">
          {/* Route summary */}
          {routeData && (
            <div className="flex-1 flex items-center gap-4">
              <div className="flex items-center gap-1.5 text-sm font-medium">
                <Route className="w-4 h-4 text-muted-foreground" />
                {routeData.distance?.text}
              </div>
              <div className="flex items-center gap-1.5 text-sm font-medium">
                <Clock className="w-4 h-4 text-muted-foreground" />
                {routeData.duration?.text}
              </div>
            </div>
          )}

          <Button
            onClick={isTracking ? stopTracking : startTracking}
            variant={isTracking ? "destructive" : "default"}
            className="shrink-0"
          >
            {isTracking ? "Остановить" : "Начать навигацию"}
          </Button>
        </div>

        {lastLocation && (
          <p className="text-[10px] text-muted-foreground text-center mt-1.5">
            <MapPin className="w-3 h-3 inline mr-1" />
            {lastLocation.lat.toFixed(5)}, {lastLocation.lng.toFixed(5)}
            {lastLocation.speed > 0 && ` · ${lastLocation.speed} км/ч`}
          </p>
        )}
      </div>
    </div>
  );
};
