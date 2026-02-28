/**
 * MapboxGeocoding — drop-in replacement for GooglePlacesAutocomplete
 * Uses Mapbox Geocoding API directly (no Edge Function / no Google API key needed).
 * Keeps the same props interface so every parent component works unchanged.
 */

import { useState, useRef, useEffect, useCallback } from "react";
import { MapPin, Loader2, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { MAPBOX_CONFIG } from "@/config/mapbox";

/* ── Types (identical to old GooglePlaces interface) ──────────────────────── */
export interface PlaceDetails {
  place_id: string;
  formatted_address: string;
  lat: number;
  lng: number;
}

export interface MapboxGeocodingProps {
  value: string;
  onChange: (value: string) => void;
  onSelect: (details: PlaceDetails) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  icon?: React.ReactNode;
  /** BCP-47 language code: "ru" | "uz" | "en"  (default "ru") */
  language?: string;
  /** Comma-separated ISO 3166-1 country codes to restrict results */
  countries?: string;
}

interface MapboxFeature {
  id: string;
  place_name: string;
  text: string;
  center: [number, number]; // [lng, lat]
  context?: Array<{ id: string; text: string }>;
}

/* ── Debounce ─────────────────────────────────────────────────────────────── */
function useDebounce<T>(value: T, delay: number): T {
  const [dv, setDv] = useState(value);
  useEffect(() => {
    const h = setTimeout(() => setDv(value), delay);
    return () => clearTimeout(h);
  }, [value, delay]);
  return dv;
}

/* ── Main component ───────────────────────────────────────────────────────── */
export function MapboxGeocoding({
  value,
  onChange,
  onSelect,
  placeholder = "Введите адрес",
  disabled = false,
  className,
  icon,
  language = "ru",
  countries = "uz,kz,kg,tj,tm,ru,af",
}: MapboxGeocodingProps) {
  const [features, setFeatures]         = useState<MapboxFeature[]>([]);
  const [isOpen, setIsOpen]             = useState(false);
  const [loading, setLoading]           = useState(false);
  const [highlighted, setHighlighted]   = useState(-1);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef     = useRef<HTMLInputElement>(null);
  const abortRef     = useRef<AbortController | null>(null);

  const debounced = useDebounce(value, 280);

  /* Fetch suggestions from Mapbox Geocoding v5 */
  const fetchSuggestions = useCallback(async (query: string) => {
    if (query.length < 2) { setFeatures([]); return; }

    // Cancel previous request
    abortRef.current?.abort();
    abortRef.current = new AbortController();

    setLoading(true);
    try {
      const token   = MAPBOX_CONFIG.accessToken;
      const encoded = encodeURIComponent(query);
      const url = [
        `https://api.mapbox.com/geocoding/v5/mapbox.places/${encoded}.json`,
        `?access_token=${token}`,
        `&language=${language}`,
        `&country=${countries}`,
        `&proximity=69.3,41.3`,           // bias towards Tashkent / Central Asia
        `&types=poi,address,place,region`,
        `&limit=7`,
        `&autocomplete=true`,
      ].join("");

      const res  = await fetch(url, { signal: abortRef.current.signal });
      const data = await res.json();
      setFeatures(data.features ?? []);
      if ((data.features ?? []).length > 0) setIsOpen(true);
    } catch (err: unknown) {
      if ((err as Error).name !== "AbortError") console.error("Mapbox geocoding error:", err);
    } finally {
      setLoading(false);
    }
  }, [language, countries]);

  useEffect(() => {
    if (debounced && debounced.length >= 2) fetchSuggestions(debounced);
    else { setFeatures([]); setIsOpen(false); }
  }, [debounced, fetchSuggestions]);

  /* Close on outside click */
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  /* Keyboard navigation */
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!isOpen || features.length === 0) return;
    if (e.key === "ArrowDown")  { e.preventDefault(); setHighlighted(i => Math.min(i + 1, features.length - 1)); }
    if (e.key === "ArrowUp")    { e.preventDefault(); setHighlighted(i => Math.max(i - 1, 0)); }
    if (e.key === "Escape")     { setIsOpen(false); setHighlighted(-1); }
    if (e.key === "Enter" && highlighted >= 0) {
      e.preventDefault();
      handleSelect(features[highlighted]);
    }
  };

  const handleSelect = (f: MapboxFeature) => {
    const details: PlaceDetails = {
      place_id:          f.id,
      formatted_address: f.place_name,
      lat:               f.center[1],
      lng:               f.center[0],
    };
    onChange(f.place_name);
    onSelect(details);
    setIsOpen(false);
    setHighlighted(-1);
  };

  /** Extract secondary text (everything after the first comma) */
  const secondary = (f: MapboxFeature) => {
    const comma = f.place_name.indexOf(",");
    return comma > -1 ? f.place_name.slice(comma + 1).trim() : "";
  };

  const clear = () => {
    onChange("");
    setFeatures([]);
    setIsOpen(false);
    inputRef.current?.focus();
  };

  return (
    <div ref={containerRef} className={cn("relative", className)}>
      <div className="relative">
        {icon && (
          <div className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">
            {icon}
          </div>
        )}
        <Input
          ref={inputRef}
          value={value}
          onChange={e => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          onFocus={() => { if (features.length > 0) setIsOpen(true); }}
          placeholder={placeholder}
          disabled={disabled}
          className={cn(icon && "pl-10", value && "pr-16")}
        />
        <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
          {loading && <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />}
          {value && !loading && (
            <button type="button" onClick={clear} className="p-1 hover:bg-muted rounded">
              <X className="w-4 h-4 text-muted-foreground" />
            </button>
          )}
        </div>
      </div>

      {/* Suggestions dropdown */}
      {isOpen && features.length > 0 && (
        <div className="absolute z-50 w-full mt-1 bg-popover border border-border rounded-lg shadow-lg overflow-hidden max-h-64 overflow-y-auto">
          {features.map((f, idx) => (
            <button
              key={f.id}
              type="button"
              onClick={() => handleSelect(f)}
              className={cn(
                "w-full px-3 py-2.5 text-left flex items-start gap-2 transition-colors",
                highlighted === idx ? "bg-accent text-accent-foreground" : "hover:bg-muted"
              )}
            >
              <MapPin className="w-4 h-4 mt-0.5 text-muted-foreground shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="font-medium text-sm truncate">{f.text}</p>
                {secondary(f) && (
                  <p className="text-xs text-muted-foreground truncate">{secondary(f)}</p>
                )}
              </div>
            </button>
          ))}
          {/* Mapbox attribution (required by Mapbox ToS) */}
          <div className="px-3 py-1.5 border-t bg-muted/50 flex items-center justify-end gap-1">
            <span className="text-[10px] text-muted-foreground">© Mapbox © OpenStreetMap</span>
          </div>
        </div>
      )}
    </div>
  );
}

/* Keep old name as alias so existing imports don't break */
export const GooglePlacesAutocomplete = MapboxGeocoding;
