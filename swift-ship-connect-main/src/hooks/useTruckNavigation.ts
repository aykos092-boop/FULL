/**
 * useTruckNavigation — production-grade Mapbox Directions navigation hook.
 *
 * Features:
 *  • Mapbox Directions API (driving-traffic profile)
 *  • Truck routing options (avoid ferry, toll, motorway; weight/height params via notes)
 *  • Real-time rerouting when off-route (> OFF_ROUTE_THRESHOLD metres)
 *  • Turn-by-turn step tracking with multi-language voice instructions
 *  • ETA calculation, distance remaining, arrival detection
 *  • Debounced reroute calls (prevents API spam)
 */

import { useState, useCallback, useRef, useEffect } from "react";
import { MAPBOX_CONFIG } from "@/config/mapbox";

/* ── Constants ────────────────────────────────────────────────────────────── */
const TOKEN            = MAPBOX_CONFIG.accessToken;
const DIRECTIONS_BASE  = "https://api.mapbox.com/directions/v5/mapbox";
const OFF_ROUTE_M      = 40;     // metres before rerouting
const ARRIVAL_M        = 25;     // metres — arrival detection
const REROUTE_DEBOUNCE = 4000;   // ms between reroute calls
const ANNOUNCE_M       = 250;    // announce next step at ≤ 250m

/* ── Types ────────────────────────────────────────────────────────────────── */
export interface Coords { lat: number; lng: number }

export interface TruckOptions {
  avoidFerry?:    boolean;
  avoidToll?:     boolean;
  avoidMotorway?: boolean;
  heightM?:       number;   // vehicle height in metres (informational)
  weightT?:       number;   // vehicle weight in tonnes (informational)
  hazmat?:        boolean;
}

export interface NavStep {
  instruction:    string;   // localised text
  distanceM:      number;
  durationS:      number;
  maneuver:       string;   // "turn-left" | "turn-right" | "merge" | "arrive" | ...
  coords:         Coords;
  bearing_before: number;
  bearing_after:  number;
}

export interface NavRoute {
  distanceM:   number;
  durationS:   number;
  geometry:    Coords[];   // full polyline
  steps:       NavStep[];
}

export interface NavState {
  route:             NavRoute | null;
  stepIndex:         number;
  distanceRemainingM: number;
  durationRemainingS: number;
  etaTime:           Date | null;
  isRerouting:       boolean;
  arrived:           boolean;
  isLoading:         boolean;
  error:             string | null;
  currentSpeed:      number;   // km/h
}

/* ── Helper: Haversine distance in metres ─────────────────────────────────── */
function distM(a: Coords, b: Coords): number {
  const R = 6_371_000;
  const dLat = (b.lat - a.lat) * Math.PI / 180;
  const dLng = (b.lng - a.lng) * Math.PI / 180;
  const s = Math.sin(dLat / 2) ** 2
    + Math.cos(a.lat * Math.PI / 180) * Math.cos(b.lat * Math.PI / 180)
    * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s));
}

/* ── Helper: closest distance from point P to line segment AB ─────────────── */
function distToSegmentM(p: Coords, a: Coords, b: Coords): number {
  const dx = b.lng - a.lng, dy = b.lat - a.lat;
  if (dx === 0 && dy === 0) return distM(p, a);
  const t = Math.max(0, Math.min(1,
    ((p.lng - a.lng) * dx + (p.lat - a.lat) * dy) / (dx * dx + dy * dy)
  ));
  return distM(p, { lat: a.lat + t * dy, lng: a.lng + t * dx });
}

/* ── Helper: min distance from point to full polyline ─────────────────────── */
function distToRouteM(pos: Coords, polyline: Coords[]): number {
  let min = Infinity;
  for (let i = 0; i + 1 < polyline.length; i++) {
    const d = distToSegmentM(pos, polyline[i], polyline[i + 1]);
    if (d < min) min = d;
  }
  return min;
}

/* ── Helper: compute distance remaining from current step ────────────────── */
function distFromStepToEnd(steps: NavStep[], stepIdx: number): number {
  return steps.slice(stepIdx).reduce((s, st) => s + st.distanceM, 0);
}

/* ── Multi-language voice instruction builder ─────────────────────────────── */
const MANEUVER_TEXT: Record<string, Record<string, string>> = {
  "turn-left":       { ru: "Поверните налево",        uz: "Chapga buriling",        en: "Turn left" },
  "turn-right":      { ru: "Поверните направо",       uz: "O'ngga buriling",        en: "Turn right" },
  "turn-sharp-left": { ru: "Резкий поворот налево",   uz: "Keskin chapga buriling", en: "Sharp left" },
  "turn-sharp-right":{ ru: "Резкий поворот направо",  uz: "Keskin o'ngga buriling", en: "Sharp right" },
  "turn-slight-left":{ ru: "Держитесь левее",         uz: "Chapga og'ing",          en: "Keep left" },
  "turn-slight-right":{ ru:"Держитесь правее",        uz: "O'ngga og'ing",          en: "Keep right" },
  "merge":           { ru: "Перестройтесь",           uz: "Qo'shiling",             en: "Merge" },
  "ramp-left":       { ru: "Съезд налево",            uz: "Chapga chiqing",         en: "Take the left ramp" },
  "ramp-right":      { ru: "Съезд направо",           uz: "O'ngga chiqing",         en: "Take the right ramp" },
  "fork-left":       { ru: "На развилке — левее",     uz: "Ayrilishda chapga",      en: "At the fork, keep left" },
  "fork-right":      { ru: "На развилке — правее",    uz: "Ayrilishda o'ngga",      en: "At the fork, keep right" },
  "roundabout":      { ru: "Въезжайте на кольцо",     uz: "Aylana yo'lga kiring",   en: "Enter the roundabout" },
  "roundabout-exit": { ru: "Съезжайте с кольца",      uz: "Aylana yo'ldan chiqing", en: "Exit the roundabout" },
  "straight":        { ru: "Продолжайте прямо",       uz: "To'g'ri davom eting",    en: "Continue straight" },
  "arrive":          { ru: "Вы прибыли",              uz: "Yetib keldingiz",        en: "You have arrived" },
  "depart":          { ru: "Начинайте движение",      uz: "Harakatni boshlang",     en: "Depart" },
};

export function getManeuverText(maneuver: string, lang: string): string {
  const map = MANEUVER_TEXT[maneuver] || MANEUVER_TEXT["straight"];
  const code = lang.startsWith("uz") ? "uz" : lang.startsWith("ru") ? "ru" : "en";
  return map[code] ?? map["en"];
}

export function buildVoiceInstruction(step: NavStep, distM: number, lang: string): string {
  const action = getManeuverText(step.maneuver, lang);
  const code   = lang.startsWith("uz") ? "uz" : lang.startsWith("ru") ? "ru" : "en";
  const dist   = distM >= 1000
    ? `${(distM / 1000).toFixed(1)} ${code === "uz" ? "km" : code === "ru" ? "км" : "km"}`
    : `${Math.round(distM)} ${code === "uz" ? "metr" : code === "ru" ? "метров" : "meters"}`;

  if (code === "ru") return `Через ${dist} ${action.toLowerCase()}`;
  if (code === "uz") return `${dist} dan keyin ${action.toLowerCase()}`;
  return `In ${dist}, ${action}`;
}

export function buildRerouteInstruction(lang: string): string {
  const code = lang.startsWith("uz") ? "uz" : lang.startsWith("ru") ? "ru" : "en";
  return { ru: "Пересчёт маршрута", uz: "Marshrut qayta hisoblanmoqda", en: "Rerouting" }[code];
}

export function buildArrivalInstruction(lang: string): string {
  const code = lang.startsWith("uz") ? "uz" : lang.startsWith("ru") ? "ru" : "en";
  return {
    ru: "Вы прибыли к месту назначения. Поздравляем!",
    uz: "Manzilga yetib keldingiz. Tabriklaymiz!",
    en: "You have arrived at your destination. Congratulations!"
  }[code];
}

/* ── Mapbox Directions API ────────────────────────────────────────────────── */
async function fetchMapboxRoute(
  origin:      Coords,
  destination: Coords,
  opts:        TruckOptions,
  lang:        string,
): Promise<NavRoute> {
  const exclude: string[] = [];
  if (opts.avoidFerry)    exclude.push("ferry");
  if (opts.avoidToll)     exclude.push("toll");
  if (opts.avoidMotorway) exclude.push("motorway");

  const params = new URLSearchParams({
    access_token:  TOKEN,
    steps:         "true",
    geometries:    "geojson",
    overview:      "full",
    annotations:   "duration,distance,speed",
    language:      lang.startsWith("uz") ? "en" : lang, // Mapbox doesn't have Uzbek — use RU/EN
    alternatives:  "false",
    voice_instructions: "false",
  });
  if (exclude.length) params.set("exclude", exclude.join(","));

  const coords = `${origin.lng},${origin.lat};${destination.lng},${destination.lat}`;
  const url    = `${DIRECTIONS_BASE}/driving-traffic/${coords}?${params}`;

  const res  = await fetch(url);
  const data = await res.json();

  if (!res.ok || !data.routes?.length) {
    throw new Error(data.message || "No route found");
  }

  const r    = data.routes[0];
  const lang3 = lang.startsWith("uz") ? "en" : lang.startsWith("ru") ? "ru" : "en";

  /* Parse steps */
  const steps: NavStep[] = [];
  for (const leg of r.legs) {
    for (const s of leg.steps) {
      const m = s.maneuver;
      const maneuverKey = m.type === "turn"
        ? `turn-${m.modifier?.replace(" ", "-") ?? "straight"}`
        : m.type === "roundabout" || m.type === "rotary"
          ? "roundabout"
          : m.type === "exit roundabout" || m.type === "exit rotary"
            ? "roundabout-exit"
            : m.type;

      const instruction = m.instruction || getManeuverText(maneuverKey, lang3);

      steps.push({
        instruction,
        distanceM:      s.distance,
        durationS:      s.duration,
        maneuver:       maneuverKey,
        coords:         { lat: m.location[1], lng: m.location[0] },
        bearing_before: m.bearing_before ?? 0,
        bearing_after:  m.bearing_after  ?? 0,
      });
    }
  }

  /* Parse full geometry polyline */
  const geometry: Coords[] = r.geometry.coordinates.map(
    ([lng, lat]: [number, number]) => ({ lat, lng })
  );

  return {
    distanceM: r.distance,
    durationS: r.duration,
    geometry,
    steps,
  };
}

/* ── Main hook ────────────────────────────────────────────────────────────── */
export function useTruckNavigation(lang = "ru") {
  const [state, setState] = useState<NavState>({
    route:              null,
    stepIndex:          0,
    distanceRemainingM: 0,
    durationRemainingS: 0,
    etaTime:            null,
    isRerouting:        false,
    arrived:            false,
    isLoading:          false,
    error:              null,
    currentSpeed:       0,
  });

  const lastRerouteRef   = useRef<number>(0);
  const announcedStepRef = useRef<number>(-1);
  const onVoiceRef       = useRef<((text: string) => void) | null>(null);
  const destRef          = useRef<Coords | null>(null);
  const truckOptsRef     = useRef<TruckOptions>({});

  /* Register a voice callback (called by component with speak()) */
  const setVoiceCallback = useCallback((cb: (text: string) => void) => {
    onVoiceRef.current = cb;
  }, []);

  const speak = useCallback((text: string) => {
    onVoiceRef.current?.(text);
  }, []);

  /* Build/rebuild route */
  const buildRoute = useCallback(async (
    from: Coords,
    to:   Coords,
    opts: TruckOptions = {},
  ) => {
    destRef.current     = to;
    truckOptsRef.current = opts;

    setState(s => ({ ...s, isLoading: true, error: null, arrived: false }));
    try {
      const route = await fetchMapboxRoute(from, to, opts, lang);
      const distRem = route.distanceM;
      const durRem  = route.durationS;

      setState(s => ({
        ...s,
        route,
        stepIndex:          0,
        distanceRemainingM: distRem,
        durationRemainingS: durRem,
        etaTime:            new Date(Date.now() + durRem * 1000),
        isRerouting:        false,
        arrived:            false,
        isLoading:          false,
      }));
      announcedStepRef.current = -1;

      // Announce first step
      if (route.steps.length > 0) {
        const step = route.steps[0];
        speak(buildVoiceInstruction(step, step.distanceM, lang));
      }
    } catch (err) {
      setState(s => ({
        ...s,
        isLoading: false,
        error:     err instanceof Error ? err.message : "Route error",
      }));
    }
  }, [lang, speak]);

  /* Called from GPS watchPosition every update */
  const updatePosition = useCallback((pos: Coords, speedKmh = 0) => {
    setState(s => {
      if (!s.route || s.arrived) return s;
      const { route, stepIndex } = s;

      /* ── Arrival detection ────────────────────────────────────── */
      const destDist = destRef.current ? distM(pos, destRef.current) : Infinity;
      if (destDist < ARRIVAL_M) {
        speak(buildArrivalInstruction(lang));
        return { ...s, arrived: true, distanceRemainingM: 0, durationRemainingS: 0, currentSpeed: speedKmh };
      }

      /* ── Off-route detection → reroute ───────────────────────── */
      const distToRoute = distToRouteM(pos, route.geometry);
      const now         = Date.now();
      if (distToRoute > OFF_ROUTE_M && now - lastRerouteRef.current > REROUTE_DEBOUNCE && destRef.current) {
        lastRerouteRef.current = now;
        speak(buildRerouteInstruction(lang));
        // Async reroute — don't block setState
        fetchMapboxRoute(pos, destRef.current, truckOptsRef.current, lang)
          .then(newRoute => {
            setState(prev => ({
              ...prev,
              route:              newRoute,
              stepIndex:          0,
              distanceRemainingM: newRoute.distanceM,
              durationRemainingS: newRoute.durationS,
              etaTime:            new Date(Date.now() + newRoute.durationS * 1000),
              isRerouting:        false,
            }));
            announcedStepRef.current = -1;
          })
          .catch(console.error);
        return { ...s, isRerouting: true };
      }

      /* ── Step advancement ─────────────────────────────────────── */
      let nextIdx = stepIndex;
      for (let i = stepIndex; i < route.steps.length; i++) {
        const step = route.steps[i];
        const d    = distM(pos, step.coords);
        if (d < 30 && i > nextIdx) { nextIdx = i; break; }
        if (d < 80 && i === stepIndex) { nextIdx = i; break; }
      }

      /* ── Distance remaining ───────────────────────────────────── */
      const distRem = distFromStepToEnd(route.steps, nextIdx);
      const durRem  = speedKmh > 5
        ? (distRem / (speedKmh / 3.6))
        : distRem / 10; // 36 km/h fallback

      /* ── Voice announcement at ANNOUNCE_M from next step ──────── */
      const nextStep = route.steps[nextIdx];
      if (nextStep && nextIdx !== announcedStepRef.current) {
        const distToNext = distM(pos, nextStep.coords);
        if (distToNext < ANNOUNCE_M) {
          announcedStepRef.current = nextIdx;
          speak(buildVoiceInstruction(nextStep, distToNext, lang));
        }
      }

      return {
        ...s,
        stepIndex:          nextIdx,
        distanceRemainingM: distRem,
        durationRemainingS: durRem,
        etaTime:            new Date(Date.now() + durRem * 1000),
        currentSpeed:       speedKmh,
      };
    });
  }, [lang, speak]);

  /* Geocode address via Mapbox Geocoding when only text is available */
  const geocodeAddress = useCallback(async (address: string): Promise<Coords | null> => {
    try {
      const encoded = encodeURIComponent(address);
      const url = `https://api.mapbox.com/geocoding/v5/mapbox.places/${encoded}.json`
        + `?access_token=${TOKEN}&language=${lang}&country=uz,kz,kg,tj,tm,ru&limit=1`;
      const res  = await fetch(url);
      const data = await res.json();
      if (data.features?.[0]) {
        const [lng, lat] = data.features[0].center;
        return { lat, lng };
      }
    } catch (e) { console.error("Geocode error:", e); }
    return null;
  }, [lang]);

  /* Format distance for display */
  const formatDist = (m: number) =>
    m >= 1000 ? `${(m / 1000).toFixed(1)} км` : `${Math.round(m)} м`;

  /* Format duration for display */
  const formatDur = (s: number) => {
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    return h > 0 ? `${h} ч ${m} мин` : `${m} мин`;
  };

  return {
    ...state,
    buildRoute,
    updatePosition,
    geocodeAddress,
    setVoiceCallback,
    formatDist,
    formatDur,
  };
}
