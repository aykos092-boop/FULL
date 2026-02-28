import { useState } from "react";
import { useLocation, Link } from "react-router-dom";
import { CreateOrderForm } from "./CreateOrderForm";
import { OrdersList } from "./OrdersList";
import { MyDealsList } from "@/components/deals/MyDealsList";
import { FavoriteCarriersList } from "@/components/favorites/FavoriteCarriersList";
import { useLanguage } from "@/contexts/LanguageContext";
import { useFirebaseAuth } from "@/contexts/FirebaseAuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { MapPin, Truck, Package } from "lucide-react";
import { DealLiveStatus } from "@/components/tracking/DealLiveStatus";

const TrackingSection = () => {
  const { t } = useLanguage();
  const { user } = useFirebaseAuth();
  const [deals, setDeals] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;
    supabase
      .from("deals")
      .select("id, status, agreed_price, created_at, order:orders!order_id(pickup_address, delivery_address, cargo_type)")
      .eq("client_id", user.uid)
      .in("status", ["accepted", "in_transit", "pending"])
      .order("created_at", { ascending: false })
      .limit(10)
      .then(({ data }) => {
        setDeals(data || []);
        setLoading(false);
      });
  }, [user?.uid]); // user?.uid is a stable string — avoids re-running on every render

  const statusColor: Record<string, string> = {
    pending:    "bg-yellow-100 text-yellow-700",
    accepted:   "bg-blue-100 text-blue-700",
    in_transit: "bg-purple-100 text-purple-700",
    delivered:  "bg-green-100 text-green-700",
  };

  if (loading) return <div className="text-center py-10 text-muted-foreground">{t("common.loading")}</div>;

  if (!deals.length) {
    return (
      <Card>
        <CardContent className="py-12 text-center">
          <Package className="w-10 h-10 mx-auto text-muted-foreground mb-3" />
          <p className="text-muted-foreground">{t("tracking.noActiveDeals")}</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <h2 className="text-xl font-semibold flex items-center gap-2">
        <MapPin className="w-5 h-5 text-primary" />
        {t("tracking.title")}
      </h2>
      <div className="grid gap-4">
        {deals.map((deal) => (
          <Card key={deal.id}>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base flex items-center gap-2">
                  <Truck className="w-4 h-4 text-muted-foreground" />
                  {deal.order?.cargo_type || t("tracking.cargo")}
                </CardTitle>
                <Badge className={statusColor[deal.status] || "bg-gray-100 text-gray-700"}>
                  {t(`tracking.status.${deal.status}`)}
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-2">
              <div className="text-sm text-muted-foreground space-y-1">
                <div className="flex items-center gap-2">
                  <span className="font-medium text-xs uppercase">{t("tracking.from")}:</span>
                  <span className="truncate">{deal.order?.pickup_address}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-medium text-xs uppercase">{t("tracking.to")}:</span>
                  <span className="truncate">{deal.order?.delivery_address}</span>
                </div>
              </div>
              {/* Live driver status — visible without navigating */}
              {deal.status === "in_transit" && (
                <div className="mt-2">
                  <DealLiveStatus dealId={deal.id} />
                </div>
              )}

              {/* Full tracking page link */}
              <Link to={`/tracking/${deal.id}`}>
                <Button size="sm" variant={deal.status === "in_transit" ? "outline" : "default"} className="w-full mt-2">
                  <MapPin className="w-4 h-4 mr-2" />
                  {t("map.liveTracking")}
                </Button>
              </Link>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
};

export const ClientDashboard = () => {
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const location = useLocation();

  // Determine active section from hash
  const hash = location.hash.replace('#', '') || 'orders';

  const handleOrderCreated = () => {
    setRefreshTrigger((prev) => prev + 1);
  };

  // Render content based on hash
  const renderContent = () => {
    switch (hash) {
      case 'deals':
        return <MyDealsList />;
      case 'favorites':
        return <FavoriteCarriersList />;
      case 'create-order':
        return (
          <div className="max-w-2xl">
            <CreateOrderForm onSuccess={handleOrderCreated} />
          </div>
        );
      case 'tracking':
        return <TrackingSection />;
      case 'orders':
      default:
        return <OrdersList refreshTrigger={refreshTrigger} />;
    }
  };

  return (
    <div className="space-y-6 animate-fade-up">
      {renderContent()}
    </div>
  );
};
