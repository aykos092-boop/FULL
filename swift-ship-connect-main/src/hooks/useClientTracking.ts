/**
 * useClientTracking — subscribes to a driver's live position via Supabase Realtime.
 *
 * Usage (client / dispatcher side):
 *   const { location, status, isOnline, eta } = useClientTracking(dealId, destCoords);
 *
 * Architecture:
 *  • Subscribe to Supabase Realtime channel `driver:{dealId}`
 *  • Receive `location` broadcast events (every ~1–2 s)
 *  • Receive `status` broadcast events (immediate on driver change)
 *  • Load last known position from `vehicle_locations` table on mount (for cold start)
 *  • Mark driver as offline if no update for OFFLINE_TIMEOUT_MS
 *  • ETA computed from live speed + remaining distance
 */

import { useState, useEffect, useRef, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { DriverStatus, LocationPayload } from "./useDriverTracking";

/* ── ref-sync helper ──────────────────────────────────────────────────────── */
// All props that must NOT trigger re-subscription are stored in refs so that
// their identity changes don't cause useEffect / useCallback to re-fire.

/* ── Constants ────────────────────────────────────────────────────────────── */
const OFFLINE_TIMEOUT_MS = 30_000; // 30 s without update = offline

/* ── Haversine ────────────────────────────────────────────────────────────── */
function distKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLng = (lng2 - lng1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180)
    * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export interface TrackingState {
  location:     LocationPayload | null;
  status:       DriverStatus;
  isOnline:     boolean;
  lastSeenAgo:  number | null;   // seconds
  etaMinutes:   number | null;
  distKm:       number | null;
  trackHistory: LocationPayload[];  // last 50 positions for route trail
}

/* ── Geofence event detection ───────────────────────────────────────────────
 * Emits events when driver enters/leaves defined zones.
 */
export interface GeoZone {
  id:     string;
  name:   string;
  lat:    number;
  lng:    number;
  radius: number; // metres
}

export interface GeoEvent {
  zoneId:    string;
  zoneName:  string;
  type:      "enter" | "exit";
  timestamp: number;
}

/* ── Hook ─────────────────────────────────────────────────────────────────── */
export function useClientTracking(
  dealId:     string | undefined,
  destCoords?: { lat: number; lng: number } | null,
  zones?:      GeoZone[],
  onGeoEvent?: (event: GeoEvent) => void,
) {
  const [state, setState] = useState<TrackingState>({
    location:    null,
    status:      "idle",
    isOnline:    false,
    lastSeenAgo: null,
    etaMinutes:  null,
    distKm:      null,
    trackHistory: [],
  });

  const offlineTimerRef  = useRef<NodeJS.Timeout | null>(null);
  const lastSeenRef      = useRef<number | null>(null);
  const insideZonesRef   = useRef<Set<string>>(new Set());

  // ── Prop refs — keeps callbacks stable across parent re-renders ──────────
  const destCoordsRef = useRef(destCoords);
  const zonesRef      = useRef(zones);
  const onGeoEventRef = useRef(onGeoEvent);

  // Sync refs every render (cheap, no effect overhead)
  destCoordsRef.current = destCoords;
  zonesRef.current      = zones;
  onGeoEventRef.current = onGeoEvent;

  /* ── Check geofences ─────────────────────────────────────────── */
  // Stable: reads zones/onGeoEvent from refs — never recreated.
  const checkGeofences = useCallback((lat: number, lng: number) => {
    if (!zonesRef.current || !onGeoEventRef.current) return;
    zonesRef.current.forEach(z => {
      const d = distKm(lat, lng, z.lat, z.lng) * 1000; // to metres
      const inside = d <= z.radius;
      const wasInside = insideZonesRef.current.has(z.id);
      if (inside && !wasInside) {
        insideZonesRef.current.add(z.id);
        onGeoEventRef.current!({ zoneId: z.id, zoneName: z.name, type: "enter", timestamp: Date.now() });
      } else if (!inside && wasInside) {
        insideZonesRef.current.delete(z.id);
        onGeoEventRef.current!({ zoneId: z.id, zoneName: z.name, type: "exit", timestamp: Date.now() });
      }
    });
  }, []); // ← empty deps: function identity is stable for the lifetime of the hook

  /* ── Process incoming location ──────────────────────────────── */
  // Stable: reads destCoords from ref — never recreated due to parent re-renders.
  const processLocation = useCallback((payload: LocationPayload) => {
    lastSeenRef.current = Date.now();

    // ETA calculation — read destCoords from ref (avoids recreating on every render)
    const dest = destCoordsRef.current;
    let etaMinutes: number | null = null;
    let dKm: number | null = null;
    if (dest) {
      dKm = distKm(payload.lat, payload.lng, dest.lat, dest.lng);
      const speedKmh = payload.speed > 3 ? payload.speed : 35; // fallback 35 km/h
      etaMinutes = (dKm / speedKmh) * 60;
    }

    // Geofences
    checkGeofences(payload.lat, payload.lng);

    setState(prev => ({
      ...prev,
      location:    payload,
      isOnline:    true,
      lastSeenAgo: 0,
      etaMinutes,
      distKm:      dKm,
      trackHistory: [
        payload,
        ...prev.trackHistory.slice(0, 49), // keep last 50
      ],
    }));

    // Reset offline timer
    if (offlineTimerRef.current) clearTimeout(offlineTimerRef.current);
    offlineTimerRef.current = setTimeout(() => {
      setState(prev => ({ ...prev, isOnline: false }));
    }, OFFLINE_TIMEOUT_MS);
  }, [checkGeofences]); // checkGeofences is stable → processLocation is stable

  /* ── Subscribe to Realtime channel ──────────────────────────── */
  useEffect(() => {
    if (!dealId) return;

    // Cold-start: load latest position from DB
    supabase
      .from("vehicle_locations")
      .select("*")
      .eq("deal_id", dealId)
      .maybeSingle()
      .then(({ data }) => {
        if (data) {
          processLocation({
            lat:       data.lat,
            lng:       data.lng,
            speed:     data.speed ?? 0,
            heading:   data.heading ?? 0,
            accuracy:  data.accuracy ?? 0,
            timestamp: new Date(data.updated_at).getTime(),
            status:    (data.status as DriverStatus) ?? "idle",
          });
        }
      });

    // Subscribe to live broadcasts
    const channel = supabase.channel(`driver:${dealId}`)
      .on("broadcast", { event: "location" }, ({ payload }) => {
        processLocation(payload as LocationPayload);
      })
      .on("broadcast", { event: "status" }, ({ payload }) => {
        setState(prev => ({ ...prev, status: payload.status as DriverStatus }));
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
      if (offlineTimerRef.current) clearTimeout(offlineTimerRef.current);
    };
  }, [dealId, processLocation]);

  /* ── Tick: update lastSeenAgo every second ───────────────────── */
  useEffect(() => {
    const tick = setInterval(() => {
      if (lastSeenRef.current) {
        const ago = Math.floor((Date.now() - lastSeenRef.current) / 1000);
        setState(prev => ({ ...prev, lastSeenAgo: ago }));
      }
    }, 1000);
    return () => clearInterval(tick);
  }, []);

  return state;
}
