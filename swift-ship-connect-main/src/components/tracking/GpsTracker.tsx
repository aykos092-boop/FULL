/**
 * GpsTracker — lightweight GPS-tracking toggle for carriers in the Deal Chat page.
 * Upgraded to use useDriverTracking (Supabase Realtime broadcast + vehicle_locations).
 * Also shows DeliveryProofUpload and DealDocuments for the deal.
 */
import { Navigation, Pause, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useDriverTracking } from "@/hooks/useDriverTracking";
import { useFirebaseAuth } from "@/contexts/FirebaseAuthContext";
import { DeliveryProofUpload } from "./DeliveryProofUpload";
import { DealDocuments } from "./DealDocuments";

interface GpsTrackerProps {
  dealId:    string;
  orderId?:  string;   // order_id of the deal — used for document management
  carrierId?: string;  // carrier_id of the deal — guards photo upload
}

export const GpsTracker = ({ dealId, orderId, carrierId }: GpsTrackerProps) => {
  const { user } = useFirebaseAuth();
  const {
    isTracking,
    lastLocation,
    error,
    startTracking,
    stopTracking,
  } = useDriverTracking(dealId, user?.uid);

  const uid = user?.uid ?? user?.id ?? "";

  return (
    <div className="space-y-4">
      {/* ── GPS tracking card ─────────────────────────────────── */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm flex items-center gap-2">
            <Navigation className="w-4 h-4" />
            GPS-трекинг
            {isTracking && (
              <Badge className="ml-auto bg-driver text-white">
                <span className="w-2 h-2 bg-white rounded-full animate-pulse mr-1" />
                Активен
              </Badge>
            )}
          </CardTitle>
        </CardHeader>

        <CardContent className="space-y-4">
          {lastLocation && (
            <div className="text-sm text-muted-foreground space-y-1">
              <p className="font-mono text-xs">
                {lastLocation.lat.toFixed(6)}, {lastLocation.lng.toFixed(6)}
              </p>
              {lastLocation.speed > 0 && (
                <p className="text-xs">{lastLocation.speed} км/ч</p>
              )}
              <p className="text-xs text-muted-foreground">
                Обновлено: {new Date(lastLocation.timestamp).toLocaleTimeString("ru-RU")}
              </p>
            </div>
          )}

          {error && (
            <p className="text-xs text-destructive">{error}</p>
          )}

          <Button
            onClick={isTracking ? stopTracking : startTracking}
            className="w-full"
            variant={isTracking ? "destructive" : "driver"}
          >
            {isTracking ? (
              <><Pause className="w-4 h-4 mr-2" /> Остановить трекинг</>
            ) : (
              <><Play className="w-4 h-4 mr-2" /> Начать трекинг</>
            )}
          </Button>

          <p className="text-xs text-muted-foreground text-center">
            {isTracking
              ? "Координаты передаются в реальном времени"
              : "Включите, чтобы клиент видел вашу позицию на карте"}
          </p>
        </CardContent>
      </Card>

      {/* ── Delivery photo confirmation ────────────────────────── */}
      <DeliveryProofUpload
        dealId={dealId}
        carrierId={carrierId ?? uid}
      />

      {/* ── Required deal documents ───────────────────────────── */}
      {orderId && (
        <DealDocuments orderId={orderId} role="carrier" />
      )}
    </div>
  );
};
