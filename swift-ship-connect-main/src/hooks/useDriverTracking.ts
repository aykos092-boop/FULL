/**
 * useDriverTracking — streams driver GPS position to Supabase Realtime.
 *
 * Architecture:
 *  • GPS watchPosition fires every ~1 second (high accuracy)
 *  • Each position is:
 *     1. Validated (anti-teleport, speed sanity check)
 *     2. Broadcast on Supabase Realtime channel `driver:{dealId}`
 *     3. Upserted into `vehicle_locations` table (for persistence / client query on load)
 *  • History saved to `shipment_tracking_history` every HISTORY_INTERVAL_MS
 *  • Driver status (driving / loading / resting / etc.) is broadcast instantly on change
 *
 * Always-on GPS features:
 *  • Auto-retry with exponential backoff on GPS error (never silently stops)
 *  • Screen Wake Lock prevents device CPU/GPS from sleeping
 *  • Keep-alive: if no update for 20s while tracking, restarts watchPosition
 *  • Visibility reconnect: when tab re-focuses, reacquires lock and restarts if stale
 */

import { useState, useCallback, useRef, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";

/* ── Constants ────────────────────────────────────────────────────────────── */
const MAX_SPEED_KMH       = 200;    // above this → GPS jump, discard
const MAX_JUMP_M          = 800;    // max metres between updates (1s interval)
const HISTORY_INTERVAL_MS = 10_000; // save to history every 10 s
const STALE_THRESHOLD_MS  = 20_000; // restart watchPosition if no update for 20 s
const KEEPALIVE_CHECK_MS  = 15_000; // how often to check for stale GPS
const INITIAL_RETRY_MS    = 3_000;  // first retry delay after GPS error
const MAX_RETRY_MS        = 30_000; // maximum retry delay (exponential backoff cap)

export type DriverStatus =
  | "driving" | "loading" | "unloading"
  | "resting" | "customs" | "break"
  | "problem" | "idle";

export interface LocationPayload {
  lat:       number;
  lng:       number;
  speed:     number;  // km/h
  heading:   number;  // degrees
  accuracy:  number;  // metres
  battery?:  number;  // 0-100 %
  timestamp: number;  // epoch ms
  status:    DriverStatus;
}

/* ── Haversine distance in metres ─────────────────────────────────────────── */
function distM(
  lat1: number, lng1: number,
  lat2: number, lng2: number,
): number {
  const R = 6_371_000;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLng = (lng2 - lng1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180)
    * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/* ── Driver status labels for UI ─────────────────────────────────────────── */
export const DRIVER_STATUS_LABELS: Record<DriverStatus, { ru: string; uz: string; en: string; color: string }> = {
  driving:   { ru: "В пути",           uz: "Harakatda",      en: "Driving",          color: "text-green-600" },
  loading:   { ru: "Погрузка",         uz: "Yuklash",        en: "Loading",          color: "text-blue-600" },
  unloading: { ru: "Разгрузка",        uz: "Tushirish",      en: "Unloading",        color: "text-cyan-600" },
  resting:   { ru: "Отдых / Сон",      uz: "Dam olish",      en: "Resting / Sleep",  color: "text-purple-600" },
  customs:   { ru: "Таможня",          uz: "Bojxona",        en: "At customs",       color: "text-yellow-700" },
  break:     { ru: "Перерыв",          uz: "Tanaffus",       en: "On break",         color: "text-orange-600" },
  problem:   { ru: "Проблема!",        uz: "Muammo!",        en: "Problem!",         color: "text-red-600" },
  idle:      { ru: "Ожидание",         uz: "Kutish",         en: "Idle",             color: "text-gray-500" },
};

/* ── Hook ─────────────────────────────────────────────────────────────────── */
export function useDriverTracking(
  dealId:   string | undefined,
  userId:   string | undefined,
  autoStart = false,
) {
  const [isTracking, setIsTracking]     = useState(false);
  const [status, setStatus]             = useState<DriverStatus>("idle");
  const [lastLocation, setLastLocation] = useState<LocationPayload | null>(null);
  const [error, setError]               = useState<string | null>(null);

  const watchIdRef       = useRef<number | null>(null);
  const channelRef       = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const lastPosRef       = useRef<GeolocationPosition | null>(null);
  const lastHistoryRef   = useRef<number>(0);
  const statusRef        = useRef<DriverStatus>("idle");
  const isTrackingRef    = useRef(false);        // mirrors isTracking, readable in callbacks
  const retryTimerRef    = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryDelayRef    = useRef(INITIAL_RETRY_MS);
  const wakeLockRef      = useRef<WakeLockSentinel | null>(null);

  /* Keep refs in sync with state */
  useEffect(() => { statusRef.current    = status;     }, [status]);
  useEffect(() => { isTrackingRef.current = isTracking; }, [isTracking]);

  /* ── Wake Lock ────────────────────────────────────────────────── */
  const acquireWakeLock = useCallback(async () => {
    try {
      if ("wakeLock" in navigator && wakeLockRef.current === null) {
        // @ts-expect-error — WakeLock types may not be in all TS versions
        wakeLockRef.current = await navigator.wakeLock.request("screen");
        wakeLockRef.current.addEventListener("release", () => {
          wakeLockRef.current = null;
        });
      }
    } catch {
      // Wake Lock not supported or permission denied — not critical
    }
  }, []);

  const releaseWakeLock = useCallback(async () => {
    try {
      if (wakeLockRef.current) {
        await wakeLockRef.current.release();
        wakeLockRef.current = null;
      }
    } catch { /* ignore */ }
  }, []);

  /* ── Channel setup ────────────────────────────────────────────── */
  const setupChannel = useCallback(() => {
    if (!dealId) return;
    if (channelRef.current) supabase.removeChannel(channelRef.current);

    channelRef.current = supabase.channel(`driver:${dealId}`, {
      config: { broadcast: { self: false } },
    });
    channelRef.current.subscribe();
  }, [dealId]);

  /* ── Broadcast + persist position ───────────────────────────────── */
  const broadcastPosition = useCallback(async (payload: LocationPayload) => {
    // 1. Realtime broadcast (sub-second for clients)
    channelRef.current?.send({
      type:  "broadcast",
      event: "location",
      payload,
    });

    if (!userId || !dealId) return;

    // 2. Upsert into vehicle_locations (latest position, for cold-start)
    await supabase.from("vehicle_locations").upsert({
      deal_id:    dealId,
      driver_id:  userId,
      lat:        payload.lat,
      lng:        payload.lng,
      speed:      payload.speed,
      heading:    payload.heading,
      accuracy:   payload.accuracy,
      status:     payload.status,
      updated_at: new Date().toISOString(),
    }, { onConflict: "deal_id" });

    // 3. History row every HISTORY_INTERVAL_MS
    const now = Date.now();
    if (now - lastHistoryRef.current > HISTORY_INTERVAL_MS) {
      lastHistoryRef.current = now;
      await supabase.from("shipment_tracking_history").insert({
        deal_id:     dealId,
        driver_id:   userId,
        lat:         payload.lat,
        lng:         payload.lng,
        speed:       payload.speed,
        heading:     payload.heading,
        status:      payload.status,
        recorded_at: new Date().toISOString(),
      });
    }
  }, [dealId, userId]);

  /* ── GPS success handler ─────────────────────────────────────────── */
  const onPosition = useCallback((pos: GeolocationPosition) => {
    const { latitude: lat, longitude: lng, speed, heading, accuracy } = pos.coords;
    const speedKmh = speed != null ? speed * 3.6 : 0;

    // Anti-teleport / jump filter
    if (lastPosRef.current) {
      const prev  = lastPosRef.current.coords;
      const dtMs  = pos.timestamp - lastPosRef.current.timestamp;
      const dm    = distM(prev.latitude, prev.longitude, lat, lng);
      const velKmh = dtMs > 0 ? (dm / dtMs) * 3_600_000 : 0;

      if (dm > MAX_JUMP_M || velKmh > MAX_SPEED_KMH) {
        console.warn("[DriverTracking] GPS jump discarded:", { dm, velKmh });
        return;
      }
    }
    lastPosRef.current = pos;

    // Successful update → reset retry backoff
    retryDelayRef.current = INITIAL_RETRY_MS;
    setError(null);

    const payload: LocationPayload = {
      lat,
      lng,
      speed:     Math.round(speedKmh),
      heading:   heading ?? 0,
      accuracy:  Math.round(accuracy),
      timestamp: pos.timestamp,
      status:    statusRef.current,
    };

    setLastLocation(payload);
    broadcastPosition(payload);
  }, [broadcastPosition]);

  /* ── Inner watchPosition starter (shared by startTracking & retry) ── */
  const startWatch = useCallback(() => {
    if (!navigator.geolocation) return;
    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
    }
    watchIdRef.current = navigator.geolocation.watchPosition(
      onPosition,
      (err) => {
        console.error("[DriverTracking] GPS error:", err);
        setError(err.message);

        // Clear the dead watch
        if (watchIdRef.current !== null) {
          navigator.geolocation.clearWatch(watchIdRef.current);
          watchIdRef.current = null;
        }

        // Auto-retry while still tracking
        if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
        retryTimerRef.current = setTimeout(() => {
          if (isTrackingRef.current) {
            console.log(`[DriverTracking] Retrying GPS (delay ${retryDelayRef.current}ms)`);
            startWatch();
            retryDelayRef.current = Math.min(retryDelayRef.current * 2, MAX_RETRY_MS);
          }
        }, retryDelayRef.current);
      },
      {
        enableHighAccuracy: true,
        timeout:            8_000,
        maximumAge:         1_000,
      },
    );
  }, [onPosition]);

  /* ── Start tracking ─────────────────────────────────────────────── */
  const startTracking = useCallback(() => {
    if (!navigator.geolocation) {
      setError("Geolocation not supported");
      return;
    }
    retryDelayRef.current = INITIAL_RETRY_MS;
    setIsTracking(true);
    isTrackingRef.current = true;
    setError(null);
    setupChannel();
    lastHistoryRef.current = 0;
    acquireWakeLock();
    startWatch();
  }, [setupChannel, startWatch, acquireWakeLock]);

  /* ── Stop tracking ─────────────────────────────────────────────── */
  const stopTracking = useCallback(() => {
    isTrackingRef.current = false;
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    if (channelRef.current) {
      supabase.removeChannel(channelRef.current);
      channelRef.current = null;
    }
    releaseWakeLock();
    setIsTracking(false);
  }, [releaseWakeLock]);

  /* ── Keep-alive: restart watchPosition if GPS goes stale ────────── */
  useEffect(() => {
    const id = setInterval(() => {
      if (!isTrackingRef.current) return;
      const lastTs = lastPosRef.current?.timestamp ?? 0;
      const stale  = Date.now() - lastTs > STALE_THRESHOLD_MS;
      if (stale) {
        console.log("[DriverTracking] GPS stale — restarting watchPosition");
        startWatch();
      }
    }, KEEPALIVE_CHECK_MS);
    return () => clearInterval(id);
  }, [startWatch]);

  /* ── Visibility reconnect: re-acquire WakeLock + restart if stale ── */
  useEffect(() => {
    const handler = () => {
      if (document.visibilityState !== "visible" || !isTrackingRef.current) return;
      acquireWakeLock();
      const lastTs = lastPosRef.current?.timestamp ?? 0;
      const stale  = Date.now() - lastTs > STALE_THRESHOLD_MS;
      if (stale) {
        console.log("[DriverTracking] Tab re-visible, GPS stale — restarting");
        startWatch();
      }
    };
    document.addEventListener("visibilitychange", handler);
    return () => document.removeEventListener("visibilitychange", handler);
  }, [acquireWakeLock, startWatch]);

  /* ── Change status ────────────────────────────────────────────── */
  const changeStatus = useCallback(async (newStatus: DriverStatus) => {
    setStatus(newStatus);
    channelRef.current?.send({
      type:    "broadcast",
      event:   "status",
      payload: { status: newStatus, timestamp: Date.now() },
    });
    if (dealId && userId) {
      await supabase.from("driver_status_log").insert({
        deal_id:   dealId,
        driver_id: userId,
        status:    newStatus,
        logged_at: new Date().toISOString(),
      });
    }
  }, [dealId, userId]);

  /* Auto-start */
  useEffect(() => {
    if (autoStart && dealId && userId) startTracking();
    return () => stopTracking();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart, dealId, userId]);

  return {
    isTracking,
    status,
    lastLocation,
    error,
    startTracking,
    stopTracking,
    changeStatus,
  };
}
