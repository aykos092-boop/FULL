/**
 * Analytics — дашборд аналитики для клиента и перевозчика
 *
 * Клиент видит: кол-во заказов, расходы, топ маршруты, статусы
 * Перевозчик видит: кол-во сделок, доходы, топ маршруты, рейтинг, статусы
 */
import { useState, useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useCurrency } from "@/contexts/CurrencyContext";
import {
  ArrowLeft, TrendingUp, Package, CheckCircle, Truck,
  Star, MapPin, BarChart3, Loader2, DollarSign, Route, Clock,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

// ── Types ─────────────────────────────────────────────────────────────────
interface DealRow {
  id: string;
  agreed_price: number;
  status: string;
  created_at: string;
  completed_at: string | null;
  order?: { pickup_address: string; delivery_address: string; cargo_type: string } | null;
}

interface OrderRow {
  id: string;
  status: string;
  created_at: string;
  client_price: number | null;
  cargo_type: string;
  pickup_address: string;
  delivery_address: string;
}

// ── Helpers ───────────────────────────────────────────────────────────────
const routeKey = (from: string, to: string) => {
  const f = from.split(",")[0].trim();
  const t2 = to.split(",")[0].trim();
  return `${f} → ${t2}`;
};

// ── Component ─────────────────────────────────────────────────────────────
const Analytics = () => {
  const navigate = useNavigate();
  const { user, role } = useAuth();
  const { format: fmtCurrency } = useCurrency();

  const [deals,  setDeals]  = useState<DealRow[]>([]);
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [rating, setRating] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [period, setPeriod] = useState<"30" | "90" | "365" | "all">("90");

  const isCarrier = role === "carrier" || role === "driver";

  useEffect(() => {
    if (!user) return;

    const fetchAll = async () => {
      setLoading(true);

      if (isCarrier) {
        // Carrier: fetch deals
        const { data } = await supabase
          .from("deals")
          .select("id, agreed_price, status, created_at, completed_at, order:orders!order_id(pickup_address, delivery_address, cargo_type)")
          .eq("carrier_id", user.id)
          .order("created_at", { ascending: false });
        setDeals(data || []);

        // Average rating
        const { data: ratingsData } = await supabase
          .from("ratings")
          .select("score")
          .eq("rated_id", user.id);
        if (ratingsData && ratingsData.length > 0) {
          const avg = ratingsData.reduce((s, r) => s + r.score, 0) / ratingsData.length;
          setRating(Math.round(avg * 10) / 10);
        }
      } else {
        // Client: fetch orders
        const { data } = await supabase
          .from("orders")
          .select("id, status, created_at, client_price, cargo_type, pickup_address, delivery_address")
          .eq("client_id", user.id)
          .order("created_at", { ascending: false });
        setOrders(data || []);
      }

      setLoading(false);
    };

    fetchAll();
  }, [user?.id, isCarrier]);

  // Filter by period
  const cutoff = useMemo(() => {
    if (period === "all") return null;
    const d = new Date();
    d.setDate(d.getDate() - parseInt(period));
    return d;
  }, [period]);

  const filteredDeals = useMemo(
    () => cutoff ? deals.filter(d => new Date(d.created_at) >= cutoff) : deals,
    [deals, cutoff],
  );
  const filteredOrders = useMemo(
    () => cutoff ? orders.filter(o => new Date(o.created_at) >= cutoff) : orders,
    [orders, cutoff],
  );

  // ── Carrier stats ───────────────────────────────────────────────────────
  const carrierStats = useMemo(() => {
    const completed = filteredDeals.filter(d => d.status === "delivered");
    const revenue   = completed.reduce((s, d) => s + (d.agreed_price || 0), 0);
    const inTransit = filteredDeals.filter(d => d.status === "in_transit").length;
    const pending   = filteredDeals.filter(d => d.status === "pending").length;

    // Top routes
    const routeMap: Record<string, number> = {};
    completed.forEach(d => {
      if (d.order?.pickup_address && d.order.delivery_address) {
        const key = routeKey(d.order.pickup_address, d.order.delivery_address);
        routeMap[key] = (routeMap[key] || 0) + 1;
      }
    });
    const topRoutes = Object.entries(routeMap)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);

    return { completed: completed.length, revenue, inTransit, pending, topRoutes };
  }, [filteredDeals]);

  // ── Client stats ────────────────────────────────────────────────────────
  const clientStats = useMemo(() => {
    const delivered = filteredOrders.filter(o => o.status === "delivered" || o.status === "completed");
    const open      = filteredOrders.filter(o => o.status === "open").length;
    const inProgress = filteredOrders.filter(o => ["accepted", "in_transit"].includes(o.status)).length;
    const spent     = delivered.reduce((s, o) => s + (o.client_price || 0), 0);

    // Top routes
    const routeMap: Record<string, number> = {};
    filteredOrders.forEach(o => {
      const key = routeKey(o.pickup_address, o.delivery_address);
      routeMap[key] = (routeMap[key] || 0) + 1;
    });
    const topRoutes = Object.entries(routeMap)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);

    // Top cargo types
    const cargoMap: Record<string, number> = {};
    filteredOrders.forEach(o => {
      cargoMap[o.cargo_type] = (cargoMap[o.cargo_type] || 0) + 1;
    });
    const topCargo = Object.entries(cargoMap)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);

    return { delivered: delivered.length, open, inProgress, spent, topRoutes, topCargo };
  }, [filteredOrders]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="border-b bg-card">
        <div className="container mx-auto px-4 py-4 flex items-center gap-4">
          <Button variant="ghost" size="icon" onClick={() => navigate("/dashboard")}>
            <ArrowLeft className="w-5 h-5" />
          </Button>
          <div>
            <h1 className="font-semibold flex items-center gap-2">
              <BarChart3 className="w-5 h-5 text-primary" />
              Аналитика
            </h1>
            <p className="text-xs text-muted-foreground">
              {isCarrier ? "Статистика перевозок" : "Статистика заказов"}
            </p>
          </div>
          {/* Period selector */}
          <div className="ml-auto flex gap-1">
            {(["30", "90", "365", "all"] as const).map(p => (
              <button
                key={p}
                onClick={() => setPeriod(p)}
                className={`px-2.5 py-1 text-xs font-medium rounded-lg transition-colors ${
                  period === p
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted text-muted-foreground hover:bg-muted/70"
                }`}
              >
                {p === "all" ? "Всё" : `${p}д`}
              </button>
            ))}
          </div>
        </div>
      </header>

      <div className="container mx-auto px-4 py-6 space-y-6">

        {/* ── KPI Cards ─────────────────────────────────────────────────── */}
        {isCarrier ? (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <KpiCard
              icon={<CheckCircle className="w-5 h-5 text-green-600" />}
              label="Завершено"
              value={String(carrierStats.completed)}
              bg="bg-green-50 dark:bg-green-950/20"
            />
            <KpiCard
              icon={<DollarSign className="w-5 h-5 text-primary" />}
              label="Доход"
              value={fmtCurrency(carrierStats.revenue, "USD")}
              bg="bg-primary/5"
            />
            <KpiCard
              icon={<Truck className="w-5 h-5 text-purple-600" />}
              label="В пути"
              value={String(carrierStats.inTransit)}
              bg="bg-purple-50 dark:bg-purple-950/20"
            />
            <KpiCard
              icon={<Star className="w-5 h-5 text-amber-500" />}
              label="Рейтинг"
              value={rating != null ? `${rating} ★` : "—"}
              bg="bg-amber-50 dark:bg-amber-950/20"
            />
          </div>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <KpiCard
              icon={<Package className="w-5 h-5 text-blue-600" />}
              label="Всего заказов"
              value={String(filteredOrders.length)}
              bg="bg-blue-50 dark:bg-blue-950/20"
            />
            <KpiCard
              icon={<CheckCircle className="w-5 h-5 text-green-600" />}
              label="Доставлено"
              value={String(clientStats.delivered)}
              bg="bg-green-50 dark:bg-green-950/20"
            />
            <KpiCard
              icon={<Truck className="w-5 h-5 text-purple-600" />}
              label="В процессе"
              value={String(clientStats.inProgress)}
              bg="bg-purple-50 dark:bg-purple-950/20"
            />
            <KpiCard
              icon={<DollarSign className="w-5 h-5 text-primary" />}
              label="Потрачено"
              value={clientStats.spent > 0 ? fmtCurrency(clientStats.spent, "USD") : "—"}
              bg="bg-primary/5"
            />
          </div>
        )}

        <div className="grid md:grid-cols-2 gap-6">
          {/* ── Top Routes ─────────────────────────────────────────────── */}
          <div className="rounded-2xl border bg-card p-5 space-y-3">
            <div className="flex items-center gap-2 mb-1">
              <Route className="w-4 h-4 text-primary" />
              <h2 className="font-semibold text-sm">Популярные маршруты</h2>
            </div>
            {(isCarrier ? carrierStats.topRoutes : clientStats.topRoutes).length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-4">Нет данных</p>
            ) : (
              (isCarrier ? carrierStats.topRoutes : clientStats.topRoutes).map(([route, count], i) => (
                <div key={route} className="flex items-center gap-3">
                  <span className="w-6 h-6 rounded-full bg-muted flex items-center justify-center text-xs font-bold text-muted-foreground shrink-0">
                    {i + 1}
                  </span>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">{route}</p>
                    <div className="mt-1 h-1.5 bg-muted rounded-full overflow-hidden">
                      <div
                        className="h-full bg-primary rounded-full"
                        style={{ width: `${Math.round((count / ((isCarrier ? carrierStats.topRoutes : clientStats.topRoutes)[0]?.[1] || 1)) * 100)}%` }}
                      />
                    </div>
                  </div>
                  <span className="text-xs font-semibold text-muted-foreground shrink-0">{count}×</span>
                </div>
              ))
            )}
          </div>

          {/* ── Status breakdown / Top cargo ───────────────────────────── */}
          <div className="rounded-2xl border bg-card p-5 space-y-3">
            <div className="flex items-center gap-2 mb-1">
              {isCarrier
                ? <><TrendingUp className="w-4 h-4 text-primary" /><h2 className="font-semibold text-sm">Разбивка по статусам</h2></>
                : <><Package className="w-4 h-4 text-primary" /><h2 className="font-semibold text-sm">Топ типов груза</h2></>
              }
            </div>
            {isCarrier ? (
              <div className="space-y-2.5">
                {(["pending", "accepted", "in_transit", "delivered", "cancelled"] as const).map(st => {
                  const cnt = filteredDeals.filter(d => d.status === st).length;
                  const total = filteredDeals.length || 1;
                  const labels: Record<string, string> = {
                    pending: "Ожидание", accepted: "Принята", in_transit: "В пути",
                    delivered: "Доставлено", cancelled: "Отменено",
                  };
                  const colors: Record<string, string> = {
                    pending: "bg-yellow-400", accepted: "bg-blue-400",
                    in_transit: "bg-purple-500", delivered: "bg-green-500", cancelled: "bg-red-400",
                  };
                  return (
                    <div key={st} className="flex items-center gap-3 text-sm">
                      <span className="w-24 text-muted-foreground truncate">{labels[st]}</span>
                      <div className="flex-1 h-1.5 bg-muted rounded-full overflow-hidden">
                        <div className={`h-full ${colors[st]} rounded-full`} style={{ width: `${Math.round(cnt / total * 100)}%` }} />
                      </div>
                      <span className="w-6 text-right font-semibold text-xs">{cnt}</span>
                    </div>
                  );
                })}
              </div>
            ) : (
              clientStats.topCargo.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-4">Нет данных</p>
              ) : (
                clientStats.topCargo.map(([type, count], i) => (
                  <div key={type} className="flex items-center gap-3">
                    <span className="w-6 h-6 rounded-full bg-muted flex items-center justify-center text-xs font-bold text-muted-foreground shrink-0">
                      {i + 1}
                    </span>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium truncate">{type}</p>
                      <div className="mt-1 h-1.5 bg-muted rounded-full overflow-hidden">
                        <div
                          className="h-full bg-primary rounded-full"
                          style={{ width: `${Math.round((count / (clientStats.topCargo[0]?.[1] || 1)) * 100)}%` }}
                        />
                      </div>
                    </div>
                    <span className="text-xs font-semibold text-muted-foreground shrink-0">{count}×</span>
                  </div>
                ))
              )
            )}
          </div>
        </div>

        {/* ── Recent activity ──────────────────────────────────────────── */}
        <div className="rounded-2xl border bg-card p-5">
          <div className="flex items-center gap-2 mb-4">
            <Clock className="w-4 h-4 text-primary" />
            <h2 className="font-semibold text-sm">Последние {isCarrier ? "сделки" : "заказы"}</h2>
          </div>
          <div className="space-y-2">
            {(isCarrier ? filteredDeals : filteredOrders).slice(0, 8).map((item: any) => (
              <div key={item.id} className="flex items-center gap-3 p-2.5 rounded-xl hover:bg-muted/40 transition-colors">
                <div className="w-8 h-8 rounded-full bg-muted flex items-center justify-center shrink-0">
                  {isCarrier
                    ? <Truck className="w-4 h-4 text-muted-foreground" />
                    : <Package className="w-4 h-4 text-muted-foreground" />
                  }
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate">
                    {isCarrier
                      ? (item.order ? `${item.order.cargo_type}` : "Сделка")
                      : item.cargo_type
                    }
                  </p>
                  <p className="text-[10px] text-muted-foreground truncate">
                    {isCarrier
                      ? (item.order ? routeKey(item.order.pickup_address, item.order.delivery_address) : "")
                      : routeKey(item.pickup_address, item.delivery_address)
                    }
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <StatusBadge status={item.status} />
                  {isCarrier && item.agreed_price > 0 && (
                    <p className="text-xs font-semibold text-primary mt-0.5">
                      {fmtCurrency(item.agreed_price, "USD")}
                    </p>
                  )}
                </div>
              </div>
            ))}
            {(isCarrier ? filteredDeals : filteredOrders).length === 0 && (
              <p className="text-sm text-muted-foreground text-center py-6">Нет данных за выбранный период</p>
            )}
          </div>
        </div>

      </div>
    </div>
  );
};

// ── Sub-components ────────────────────────────────────────────────────────

const KpiCard = ({ icon, label, value, bg }: { icon: React.ReactNode; label: string; value: string; bg: string }) => (
  <div className={`rounded-2xl border p-4 ${bg} space-y-1`}>
    <div className="flex items-center gap-2">
      {icon}
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
    </div>
    <p className="text-xl font-bold text-foreground leading-tight">{value}</p>
  </div>
);

const STATUS_LABELS: Record<string, { label: string; variant: string }> = {
  pending:    { label: "Ожидание",   variant: "bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-300" },
  open:       { label: "Открыт",     variant: "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300" },
  accepted:   { label: "Принята",    variant: "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300" },
  in_transit: { label: "В пути",     variant: "bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300" },
  delivered:  { label: "Доставлено", variant: "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300" },
  completed:  { label: "Завершён",   variant: "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300" },
  cancelled:  { label: "Отменено",   variant: "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300" },
};

const StatusBadge = ({ status }: { status: string }) => {
  const cfg = STATUS_LABELS[status] ?? { label: status, variant: "bg-muted text-muted-foreground" };
  return (
    <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${cfg.variant}`}>
      {cfg.label}
    </span>
  );
};

export default Analytics;
