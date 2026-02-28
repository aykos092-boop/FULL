import { useLanguage } from "@/contexts/LanguageContext";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Check, Zap, Star, Crown } from "lucide-react";

const plans = [
  {
    key: "free",
    icon: Zap,
    color: "text-muted-foreground",
    badgeVariant: "secondary" as const,
    priceUSD: 0,
    features: ["subscription.free.f1", "subscription.free.f2", "subscription.free.f3"],
  },
  {
    key: "pro",
    icon: Star,
    color: "text-primary",
    badgeVariant: "default" as const,
    priceUSD: 19,
    features: [
      "subscription.pro.f1",
      "subscription.pro.f2",
      "subscription.pro.f3",
      "subscription.pro.f4",
    ],
    popular: true,
  },
  {
    key: "enterprise",
    icon: Crown,
    color: "text-yellow-500",
    badgeVariant: "outline" as const,
    priceUSD: 49,
    features: [
      "subscription.enterprise.f1",
      "subscription.enterprise.f2",
      "subscription.enterprise.f3",
      "subscription.enterprise.f4",
      "subscription.enterprise.f5",
    ],
  },
];

const fallbackNames: Record<string, Record<string, string>> = {
  ru: {
    "subscription.title":         "Подписка",
    "subscription.subtitle":      "Выберите тарифный план",
    "subscription.free.name":     "Бесплатно",
    "subscription.pro.name":      "Профессионал",
    "subscription.enterprise.name": "Корпоративный",
    "subscription.perMonth":      "/ мес",
    "subscription.getStarted":    "Начать",
    "subscription.contactSales":  "Связаться",
    "subscription.popular":       "Популярный",
    "subscription.free.f1":       "До 5 заявок в месяц",
    "subscription.free.f2":       "Базовый чат",
    "subscription.free.f3":       "Стандартная поддержка",
    "subscription.pro.f1":        "Неограниченные заявки",
    "subscription.pro.f2":        "Приоритетный чат",
    "subscription.pro.f3":        "GPS-трекинг",
    "subscription.pro.f4":        "AI-помощник",
    "subscription.enterprise.f1": "Всё из Pro",
    "subscription.enterprise.f2": "Выделенный менеджер",
    "subscription.enterprise.f3": "API-доступ",
    "subscription.enterprise.f4": "Аналитика",
    "subscription.enterprise.f5": "Кастомный договор",
  },
  uz: {
    "subscription.title":         "Obuna",
    "subscription.subtitle":      "Tarif rejasini tanlang",
    "subscription.free.name":     "Bepul",
    "subscription.pro.name":      "Professional",
    "subscription.enterprise.name": "Korporativ",
    "subscription.perMonth":      "/ oy",
    "subscription.getStarted":    "Boshlash",
    "subscription.contactSales":  "Bog'lanish",
    "subscription.popular":       "Mashhur",
    "subscription.free.f1":       "Oyiga 5 ta buyurtma",
    "subscription.free.f2":       "Asosiy chat",
    "subscription.free.f3":       "Standart yordam",
    "subscription.pro.f1":        "Cheksiz buyurtmalar",
    "subscription.pro.f2":        "Ustuvor chat",
    "subscription.pro.f3":        "GPS-kuzatuv",
    "subscription.pro.f4":        "AI-yordamchi",
    "subscription.enterprise.f1": "Pro'dagi hamma narsa",
    "subscription.enterprise.f2": "Shaxsiy menejer",
    "subscription.enterprise.f3": "API-kirish",
    "subscription.enterprise.f4": "Tahlillar",
    "subscription.enterprise.f5": "Maxsus shartnoma",
  },
  en: {
    "subscription.title":         "Subscription",
    "subscription.subtitle":      "Choose your plan",
    "subscription.free.name":     "Free",
    "subscription.pro.name":      "Professional",
    "subscription.enterprise.name": "Enterprise",
    "subscription.perMonth":      "/ mo",
    "subscription.getStarted":    "Get Started",
    "subscription.contactSales":  "Contact Sales",
    "subscription.popular":       "Popular",
    "subscription.free.f1":       "Up to 5 orders/month",
    "subscription.free.f2":       "Basic chat",
    "subscription.free.f3":       "Standard support",
    "subscription.pro.f1":        "Unlimited orders",
    "subscription.pro.f2":        "Priority chat",
    "subscription.pro.f3":        "GPS tracking",
    "subscription.pro.f4":        "AI assistant",
    "subscription.enterprise.f1": "Everything in Pro",
    "subscription.enterprise.f2": "Dedicated manager",
    "subscription.enterprise.f3": "API access",
    "subscription.enterprise.f4": "Analytics",
    "subscription.enterprise.f5": "Custom contract",
  },
};

const Subscription = () => {
  const { t, language } = useLanguage();

  const tb = (key: string) =>
    t(key) !== key ? t(key) : (fallbackNames[language]?.[key] ?? key);

  return (
    <DashboardLayout>
      <div className="p-6 max-w-5xl mx-auto">
        <div className="text-center mb-10">
          <h1 className="text-3xl font-bold">{tb("subscription.title")}</h1>
          <p className="text-muted-foreground mt-2">{tb("subscription.subtitle")}</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {plans.map((plan) => {
            const Icon = plan.icon;
            return (
              <Card
                key={plan.key}
                className={
                  plan.popular
                    ? "border-primary shadow-lg ring-2 ring-primary/20 relative"
                    : "relative"
                }
              >
                {plan.popular && (
                  <div className="absolute -top-3 left-1/2 -translate-x-1/2">
                    <Badge className="px-3">{tb("subscription.popular")}</Badge>
                  </div>
                )}
                <CardHeader className="pb-4">
                  <div className="flex items-center gap-2 mb-2">
                    <Icon className={`w-5 h-5 ${plan.color}`} />
                    <CardTitle className="text-lg">
                      {tb(`subscription.${plan.key}.name`)}
                    </CardTitle>
                  </div>
                  <CardDescription>
                    <span className="text-3xl font-bold text-foreground">
                      {plan.priceUSD === 0 ? "0" : `$${plan.priceUSD}`}
                    </span>
                    <span className="text-muted-foreground ml-1 text-sm">
                      {tb("subscription.perMonth")}
                    </span>
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <ul className="space-y-2">
                    {plan.features.map((f) => (
                      <li key={f} className="flex items-start gap-2 text-sm">
                        <Check className="w-4 h-4 text-green-500 mt-0.5 flex-shrink-0" />
                        {tb(f)}
                      </li>
                    ))}
                  </ul>
                  <Button
                    className="w-full"
                    variant={plan.popular ? "default" : "outline"}
                  >
                    {plan.priceUSD === 0
                      ? tb("subscription.getStarted")
                      : plan.key === "enterprise"
                      ? tb("subscription.contactSales")
                      : tb("subscription.getStarted")}
                  </Button>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>
    </DashboardLayout>
  );
};

export default Subscription;
