import { useState, useMemo, useCallback, useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { format } from "date-fns";
import { ru, enUS } from "date-fns/locale";
import { CalendarIcon, Package, MapPin, Loader2, Tag, Check, X, Truck, Route, Globe, FileText, Shield, Award } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useFirebaseAuth } from "@/contexts/FirebaseAuthContext";
import { useToast } from "@/hooks/use-toast";
import { useLanguage } from "@/contexts/LanguageContext";
import { useCurrency, COUNTRY_CURRENCY_MAP, CURRENCIES } from "@/contexts/CurrencyContext";
import { CurrencySwitcher } from "@/components/ui/CurrencySwitcher";
import { cn } from "@/lib/utils";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Calendar } from "@/components/ui/calendar";
import { Badge } from "@/components/ui/badge";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { CargoImageUpload } from "./CargoImageUpload";
import { CargoInsurance, type InsuranceData } from "@/components/international/CargoInsurance";
import { ColdChainSettings, type ColdChainData } from "@/components/international/ColdChainSettings";
import { ADRSettings, type ADRData } from "@/components/international/ADRSettings";
import { VehicleTypeSelector, VEHICLE_TYPES } from "@/components/client/VehicleTypeSelector";
import { PriceCalculator } from "@/components/client/PriceCalculator";
import { OrderTemplates } from "@/components/client/OrderTemplates";
import { OrderRouteMap } from "@/components/map/OrderRouteMap";
import { GooglePlacesAutocomplete } from "@/components/navigation/GooglePlacesAutocomplete";

// All regions: Central Asia + International
const routeData: Record<string, { nameKey: string; country: string; flag: string; cities: string[] }> = {
  // ── Центральная Азия ────────────────────────────────────────────────────────
  uzbekistan:   { nameKey: "region.uzbekistan",   country: "UZ", flag: "🇺🇿", cities: ["Toshkent", "Samarqand", "Buxoro", "Andijon", "Namangan", "Farg'ona", "Qarshi", "Nukus", "Urganch", "Jizzax", "Termiz", "Navoiy", "Guliston", "Chirchiq", "Olmaliq"] },
  kazakhstan:   { nameKey: "region.kazakhstan",   country: "KZ", flag: "🇰🇿", cities: ["Almaty", "Nur-Sultan", "Shymkent", "Aktobe", "Karaganda", "Taraz", "Pavlodar", "Ust-Kamenogorsk", "Semey", "Atyrau", "Kostanay", "Kyzylorda", "Aktau", "Turkestan", "Petropavlovsk"] },
  kyrgyzstan:   { nameKey: "region.kyrgyzstan",   country: "KG", flag: "🇰🇬", cities: ["Bishkek", "Osh", "Jalal-Abad", "Karakol", "Tokmok", "Naryn", "Batken", "Talas", "Isfana", "Kara-Balta"] },
  tajikistan:   { nameKey: "region.tajikistan",   country: "TJ", flag: "🇹🇯", cities: ["Dushanbe", "Khujand", "Kulob", "Qurghonteppa", "Istaravshan", "Vahdat", "Konibodom", "Tursunzoda", "Isfara", "Panjakent"] },
  turkmenistan: { nameKey: "region.turkmenistan", country: "TM", flag: "🇹🇲", cities: ["Ashgabat", "Türkmenabat", "Daşoguz", "Mary", "Balkanabat", "Bayramaly", "Türkmenbaşy", "Tejen", "Serdar", "Atamyrat"] },
  afghanistan:  { nameKey: "region.afghanistan",  country: "AF", flag: "🇦🇫", cities: ["Kabul", "Herat", "Mazar-i-Sharif", "Kandahar", "Jalalabad", "Kunduz", "Balkh", "Ghazni", "Baghlan", "Khost"] },
  // ── Международные ──────────────────────────────────────────────────────────
  russia:       { nameKey: "region.russia",       country: "RU", flag: "🇷🇺", cities: ["Москва", "Санкт-Петербург", "Новосибирск", "Екатеринбург", "Омск", "Оренбург", "Самара", "Казань", "Уфа", "Нижний Новгород"] },
  turkey:       { nameKey: "region.turkey",       country: "TR", flag: "🇹🇷", cities: ["Стамбул", "Анкара", "Измир", "Мерсин", "Газиантеп", "Трабзон", "Бурса", "Адана"] },
  china:        { nameKey: "region.china",        country: "CN", flag: "🇨🇳", cities: ["Кашгар", "Урумчи", "Пекин", "Шанхай", "Гуанчжоу", "Иу", "Чэнду", "Тяньцзинь"] },
  uae:          { nameKey: "region.uae",          country: "AE", flag: "🇦🇪", cities: ["Дубай", "Абу-Даби", "Шарджа", "Аджман", "Джебель Али"] },
  germany:      { nameKey: "region.germany",      country: "DE", flag: "🇩🇪", cities: ["Берлин", "Гамбург", "Мюнхен", "Франкфурт", "Дюссельдорф", "Штутгарт"] },
  poland:       { nameKey: "region.poland",       country: "PL", flag: "🇵🇱", cities: ["Варшава", "Краков", "Гданьск", "Вроцлав", "Познань", "Лодзь"] },
  georgia:      { nameKey: "region.georgia",      country: "GE", flag: "🇬🇪", cities: ["Тбилиси", "Батуми", "Кутаиси", "Поти", "Рустави"] },
  azerbaijan:   { nameKey: "region.azerbaijan",   country: "AZ", flag: "🇦🇿", cities: ["Баку", "Гянджа", "Сумгайыт", "Аляты (порт)", "Нахичевань"] },
  iran:         { nameKey: "region.iran",         country: "IR", flag: "🇮🇷", cities: ["Тегеран", "Мешхед", "Тебриз", "Бандар-Аббас", "Захедан", "Исфахан"] },
  india:        { nameKey: "region.india",        country: "IN", flag: "🇮🇳", cities: ["Дели", "Мумбаи", "Колката", "Амритсар", "Аттари"] },
};

const CENTRAL_ASIA_KEYS = ["uzbekistan", "kazakhstan", "kyrgyzstan", "tajikistan", "turkmenistan", "afghanistan"];
const INTERNATIONAL_KEYS = Object.keys(routeData).filter(k => !CENTRAL_ASIA_KEYS.includes(k));

const INCOTERMS_OPTIONS = [
  { value: "EXW", label: "EXW — Самовывоз со склада продавца" },
  { value: "FCA", label: "FCA — Франко перевозчик" },
  { value: "CPT", label: "CPT — Перевозка оплачена до" },
  { value: "CIP", label: "CIP — Перевозка и страхование до" },
  { value: "DAP", label: "DAP — Доставка до места назначения" },
  { value: "DPU", label: "DPU — Доставка с разгрузкой" },
  { value: "DDP", label: "DDP — Доставка с оплатой пошлин" },
  { value: "FOB", label: "FOB — Франко борт (море/река)" },
  { value: "CIF", label: "CIF — Стоимость, страхование и фрахт" },
];

interface PromoCode {
  id: string;
  code: string;
  description: string | null;
  discount_percent: number | null;
  discount_amount: number | null;
  min_order_weight: number | null;
}

interface CreateOrderFormProps {
  onSuccess?: () => void;
}

export const CreateOrderForm = ({ onSuccess }: CreateOrderFormProps) => {
  const { t, language } = useLanguage();
  const { currencyInfo, setCurrency, currency } = useCurrency();
  const { user } = useFirebaseAuth();
  const { toast } = useToast();
  
  const [loading, setLoading] = useState(false);
  const [cargoImages, setCargoImages] = useState<string[]>([]);
  const [promoCode, setPromoCode] = useState("");
  const [appliedPromo, setAppliedPromo] = useState<PromoCode | null>(null);
  const [promoLoading, setPromoLoading] = useState(false);
  const [promoError, setPromoError] = useState("");
  const [showRouteMap, setShowRouteMap] = useState(false);
  const [profilePhone, setProfilePhone] = useState("");
  
  // Region/City selection state
  const [pickupRegion, setPickupRegion] = useState("");
  const [pickupCity, setPickupCity] = useState("");
  const [deliveryRegion, setDeliveryRegion] = useState("");
  const [deliveryCity, setDeliveryCity] = useState("");
  const [incoterms, setIncoterms] = useState("");
  const [insuranceData, setInsuranceData] = useState<InsuranceData | null>(null);
  const [coldChainData, setColdChainData] = useState<ColdChainData | null>(null);
  const [adrData, setAdrData] = useState<ADRData | null>(null);
  const [vehicleType, setVehicleType] = useState("");

  // Auto-detect international route when countries differ
  const isInternational = useMemo(() => {
    if (!pickupRegion || !deliveryRegion) return false;
    const pc = routeData[pickupRegion]?.country;
    const dc = routeData[deliveryRegion]?.country;
    return !!pc && !!dc && pc !== dc;
  }, [pickupRegion, deliveryRegion]);

  // Suggested currency based on delivery country
  const suggestedCurrency = useMemo(() => {
    if (!deliveryRegion || !isInternational) return null;
    const dc = routeData[deliveryRegion]?.country;
    const suggested = dc ? COUNTRY_CURRENCY_MAP[dc] : null;
    return suggested && suggested !== currency ? suggested : null;
  }, [deliveryRegion, isInternational, currency]);

  // Coordinate state for Google Places
  const [pickupCoords, setPickupCoords] = useState<{ lat: number; lng: number; placeId: string } | null>(null);
  const [deliveryCoords, setDeliveryCoords] = useState<{ lat: number; lng: number; placeId: string } | null>(null);

  // Fetch profile phone on mount
  useEffect(() => {
    if (!user) return;
    supabase
      .from("profiles")
      .select("phone")
      .eq("user_id", user.uid)
      .single()
      .then(({ data }) => {
        if (data?.phone) {
          setProfilePhone(data.phone);
          form.setValue("client_phone", data.phone);
        }
      });
  }, [user?.uid]);

  const orderSchema = useMemo(() => z.object({
    cargo_type: z.string().min(2, t("orders.cargoType")),
    weight: z.string().optional(),
    length: z.string().optional(),
    width: z.string().optional(),
    height: z.string().optional(),
    pickup_address: z.string().min(3, t("orders.pickupAddress")),
    delivery_address: z.string().min(3, t("orders.deliveryAddress")),
    pickup_date: z.date({ required_error: t("orders.pickupDate") }),
    description: z.string().optional(),
    client_price: z.string().optional(),
    client_phone: z.string().min(7, "Введите номер телефона для связи"),
  }), [t]);

  type OrderFormValues = z.infer<typeof orderSchema>;

  const form = useForm<OrderFormValues>({
    resolver: zodResolver(orderSchema),
    defaultValues: {
      cargo_type: "",
      weight: "",
      length: "",
      width: "",
      height: "",
      pickup_address: "",
      delivery_address: "",
      description: "",
      client_price: "",
      client_phone: "",
    },
  });

  // Get cities for selected region
  const pickupCities = pickupRegion ? routeData[pickupRegion]?.cities || [] : [];
  const deliveryCities = deliveryRegion ? routeData[deliveryRegion]?.cities || [] : [];

  // Update address when city changes
  const updatePickupAddress = (city: string) => {
    setPickupCity(city);
    if (pickupRegion && city) {
      const regionData = routeData[pickupRegion];
      const regionName = t(regionData.nameKey);
      form.setValue("pickup_address", `${city}, ${regionName}`);
    }
  };

  const updateDeliveryAddress = (city: string) => {
    setDeliveryCity(city);
    if (deliveryRegion && city) {
      const regionData = routeData[deliveryRegion];
      const regionName = t(regionData.nameKey);
      form.setValue("delivery_address", `${city}, ${regionName}`);
    }
  };

  const getDateLocale = () => {
    switch (language) {
      case "en": return enUS;
      default: return ru;
    }
  };

  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat('uz-UZ').format(value) + " " + t("common.currency");
  };

  const applyPromoCode = async () => {
    if (!promoCode.trim()) return;
    
    setPromoLoading(true);
    setPromoError("");

    const { data, error } = await supabase
      .from("promo_codes")
      .select("*")
      .eq("code", promoCode.trim().toUpperCase())
      .eq("is_active", true)
      .single();

    setPromoLoading(false);

    if (error || !data) {
      setPromoError(t("promo.invalid"));
      return;
    }

    if (data.max_uses && data.current_uses >= data.max_uses) {
      setPromoError(t("promo.expired"));
      return;
    }

    const weight = parseFloat(form.getValues("weight") || "0");
    if (data.min_order_weight && weight < data.min_order_weight) {
      setPromoError(`${t("orders.weight")}: ${data.min_order_weight} ${t("common.kg")}`);
      return;
    }

    const { data: usageData } = await supabase
      .from("promo_usages")
      .select("id")
      .eq("promo_code_id", data.id)
      .eq("user_id", user?.uid)
      .single();

    if (usageData) {
      setPromoError(t("promo.alreadyUsed"));
      return;
    }

    setAppliedPromo(data);
    setPromoCode("");
    toast({
      title: t("promo.applied"),
      description: data.description || "",
    });
  };

  const removePromo = () => {
    setAppliedPromo(null);
    setPromoError("");
  };

  const getDiscountText = () => {
    if (!appliedPromo) return null;
    if (appliedPromo.discount_percent) {
      return `−${appliedPromo.discount_percent}%`;
    }
    if (appliedPromo.discount_amount) {
      return `−${formatCurrency(appliedPromo.discount_amount)}`;
    }
    return null;
  };

  const onSubmit = async (data: OrderFormValues) => {
    if (!user) return;

    setLoading(true);

    const { data: orderData, error } = await supabase.from("orders").insert({
      client_id: user.uid,
      cargo_type: data.cargo_type,
      weight: data.weight ? parseFloat(data.weight) : null,
      length: data.length ? parseFloat(data.length) : null,
      width: data.width ? parseFloat(data.width) : null,
      height: data.height ? parseFloat(data.height) : null,
      pickup_address: data.pickup_address,
      delivery_address: data.delivery_address,
      pickup_date: data.pickup_date.toISOString(),
      description: data.description || null,
      photo_urls: cargoImages.length > 0 ? cargoImages : null,
      client_price: data.client_price ? parseFloat(data.client_price) : null,
      client_phone: data.client_phone || null,
      // Save coordinates from Google Places
      pickup_lat: pickupCoords?.lat || null,
      pickup_lng: pickupCoords?.lng || null,
      pickup_place_id: pickupCoords?.placeId || null,
      delivery_lat: deliveryCoords?.lat || null,
      delivery_lng: deliveryCoords?.lng || null,
      delivery_place_id: deliveryCoords?.placeId || null,
      // International shipping fields
      is_international: isInternational,
      incoterms: incoterms || null,
      pickup_country: pickupRegion ? routeData[pickupRegion]?.country : null,
      delivery_country: deliveryRegion ? routeData[deliveryRegion]?.country : null,
      // Vehicle type
      vehicle_type: vehicleType || null,
      // ADR dangerous goods
      is_adr: adrData !== null,
      adr_class: adrData?.adrClass ?? null,
      adr_un_number: adrData?.unNumber ?? null,
      adr_packaging_group: adrData?.packagingGroup ?? null,
      // Cold chain
      is_cold_chain: coldChainData !== null,
      cold_temp_min: coldChainData?.minTemp ?? null,
      cold_temp_max: coldChainData?.maxTemp ?? null,
      cold_regime: coldChainData?.regime ?? null,
      // Insurance
      has_insurance: insuranceData !== null,
      insurance_type: insuranceData?.type ?? null,
      insurance_premium: insuranceData?.premium ?? null,
    }).select().single();

    if (orderData) {
      supabase.functions.invoke("notify-new-order", {
        body: { orderId: orderData.id },
      }).catch(err => console.error("Failed to notify carriers:", err));
    }

    if (error) {
      setLoading(false);
      toast({
        title: t("common.cancel"),
        description: error.message,
        variant: "destructive",
      });
      return;
    }

    if (appliedPromo && orderData) {
      const discountApplied = appliedPromo.discount_percent 
        ? appliedPromo.discount_percent 
        : (appliedPromo.discount_amount || 0);

      await supabase.from("promo_usages").insert({
        promo_code_id: appliedPromo.id,
        user_id: user.uid,
        order_id: orderData.id,
        discount_applied: discountApplied,
      });

      await supabase
        .from("promo_codes")
        .update({ current_uses: (appliedPromo as any).current_uses + 1 })
        .eq("id", appliedPromo.id);
    }

    setLoading(false);
    toast({
      title: t("orders.create") + "!",
      description: appliedPromo ? t("promo.applied") : "",
    });
    form.reset();
    setCargoImages([]);
    setAppliedPromo(null);
    setPickupRegion("");
    setPickupCity("");
    setDeliveryRegion("");
    setDeliveryCity("");
    setPickupCoords(null);
    setDeliveryCoords(null);
    setIncoterms("");
    onSuccess?.();
  };

  return (
    <Card className="animate-fade-in">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Package className="w-5 h-5" />
          {t("orders.newOrder")}
        </CardTitle>
        <CardDescription>
          {t("orders.fillInfo")}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
            {/* Order Templates */}
            <OrderTemplates
              current={{
                cargo_type:       form.watch("cargo_type"),
                pickup_region:    pickupRegion,
                pickup_city:      pickupCity,
                pickup_address:   form.watch("pickup_address"),
                delivery_region:  deliveryRegion,
                delivery_city:    deliveryCity,
                delivery_address: form.watch("delivery_address"),
                vehicle_type:     vehicleType,
                weight:           form.watch("weight"),
                description:      form.watch("description"),
              }}
              onLoad={(tpl) => {
                if (tpl.cargo_type)       form.setValue("cargo_type",       tpl.cargo_type);
                if (tpl.pickup_address)   form.setValue("pickup_address",   tpl.pickup_address);
                if (tpl.delivery_address) form.setValue("delivery_address", tpl.delivery_address);
                if (tpl.weight)           form.setValue("weight",           tpl.weight);
                if (tpl.description)      form.setValue("description",      tpl.description);
                if (tpl.pickup_region)    setPickupRegion(tpl.pickup_region);
                if (tpl.pickup_city)      setPickupCity(tpl.pickup_city);
                if (tpl.delivery_region)  setDeliveryRegion(tpl.delivery_region);
                if (tpl.delivery_city)    setDeliveryCity(tpl.delivery_city);
                if (tpl.vehicle_type)     setVehicleType(tpl.vehicle_type);
              }}
            />

            {/* Cargo Type */}
            <FormField
              control={form.control}
              name="cargo_type"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t("orders.cargoType")} *</FormLabel>
                  <FormControl>
                    <Input placeholder={t("orders.cargoType")} {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            {/* Vehicle Type */}
            <VehicleTypeSelector value={vehicleType} onChange={setVehicleType} />

            {/* Cold Chain — авто-детект по типу груза */}
            <ColdChainSettings
              cargoType={form.watch("cargo_type")}
              onChange={setColdChainData}
            />

            {/* ADR — опасные грузы */}
            <ADRSettings onChange={setAdrData} />

            {/* Dimensions Grid */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <FormField
                control={form.control}
                name="weight"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t("orders.weight")} ({t("common.kg")})</FormLabel>
                    <FormControl>
                      <Input type="number" placeholder="0" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="length"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t("orders.dimensions")} (м)</FormLabel>
                    <FormControl>
                      <Input type="number" step="0.1" placeholder="0" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="width"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="opacity-0 hidden md:block">W</FormLabel>
                    <FormControl>
                      <Input type="number" step="0.1" placeholder="0" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="height"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="opacity-0 hidden md:block">H</FormLabel>
                    <FormControl>
                      <Input type="number" step="0.1" placeholder="0" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            {/* Pickup Location */}
            <div className="space-y-4 p-4 rounded-xl bg-driver/5 border border-driver/20">
              <div className="flex items-center gap-2 text-driver font-medium">
                <MapPin className="w-4 h-4" />
                {t("orders.pickupAddress")} *
              </div>
              <div className="grid md:grid-cols-2 gap-3">
                <Select value={pickupRegion} onValueChange={(val) => {
                  setPickupRegion(val);
                  setPickupCity("");
                }}>
                  <SelectTrigger>
                    <SelectValue placeholder={t("orders.selectRegion")} />
                  </SelectTrigger>
                  <SelectContent>
                    <div className="px-2 py-1 text-xs font-semibold text-muted-foreground">🌏 Центральная Азия</div>
                    {CENTRAL_ASIA_KEYS.map(key => (
                      <SelectItem key={key} value={key}>
                        {routeData[key].flag} {t(routeData[key].nameKey)}
                      </SelectItem>
                    ))}
                    <div className="px-2 pt-2 pb-1 text-xs font-semibold text-muted-foreground border-t mt-1">🌍 Международные</div>
                    {INTERNATIONAL_KEYS.map(key => (
                      <SelectItem key={key} value={key}>
                        {routeData[key].flag} {t(routeData[key].nameKey)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                
                <Select 
                  value={pickupCity} 
                  onValueChange={updatePickupAddress}
                  disabled={!pickupRegion}
                >
                  <SelectTrigger>
                    <SelectValue placeholder={t("orders.selectCity")} />
                  </SelectTrigger>
                  <SelectContent>
                    {pickupCities.map((city) => (
                      <SelectItem key={city} value={city}>
                        {city}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <FormField
                control={form.control}
                name="pickup_address"
                render={({ field }) => (
                  <FormItem>
                    <FormControl>
                      <GooglePlacesAutocomplete
                        value={field.value}
                        onChange={field.onChange}
                        onSelect={(details) => {
                          field.onChange(details.formatted_address);
                          setPickupCoords({
                            lat: details.lat,
                            lng: details.lng,
                            placeId: details.place_id
                          });
                        }}
                        placeholder={t("orders.pickupAddressFull") || "Полный адрес (улица, дом, ориентир)"}
                        icon={<MapPin className="w-4 h-4" />}
                        className="bg-background"
                      />
                    </FormControl>
                    <p className="text-xs text-muted-foreground mt-1">
                      Начните вводить адрес для автоподсказок Google
                    </p>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            {/* Delivery Location */}
            <div className="space-y-4 p-4 rounded-xl bg-customer/5 border border-customer/20">
              <div className="flex items-center gap-2 text-customer font-medium">
                <MapPin className="w-4 h-4" />
                {t("orders.deliveryAddress")} *
              </div>
              <div className="grid md:grid-cols-2 gap-3">
                <Select value={deliveryRegion} onValueChange={(val) => {
                  setDeliveryRegion(val);
                  setDeliveryCity("");
                }}>
                  <SelectTrigger>
                    <SelectValue placeholder={t("orders.selectRegion")} />
                  </SelectTrigger>
                  <SelectContent>
                    <div className="px-2 py-1 text-xs font-semibold text-muted-foreground">🌏 Центральная Азия</div>
                    {CENTRAL_ASIA_KEYS.map(key => (
                      <SelectItem key={key} value={key}>
                        {routeData[key].flag} {t(routeData[key].nameKey)}
                      </SelectItem>
                    ))}
                    <div className="px-2 pt-2 pb-1 text-xs font-semibold text-muted-foreground border-t mt-1">🌍 Международные</div>
                    {INTERNATIONAL_KEYS.map(key => (
                      <SelectItem key={key} value={key}>
                        {routeData[key].flag} {t(routeData[key].nameKey)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                
                <Select 
                  value={deliveryCity} 
                  onValueChange={updateDeliveryAddress}
                  disabled={!deliveryRegion}
                >
                  <SelectTrigger>
                    <SelectValue placeholder={t("orders.selectCity")} />
                  </SelectTrigger>
                  <SelectContent>
                    {deliveryCities.map((city) => (
                      <SelectItem key={city} value={city}>
                        {city}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <FormField
                control={form.control}
                name="delivery_address"
                render={({ field }) => (
                  <FormItem>
                    <FormControl>
                      <GooglePlacesAutocomplete
                        value={field.value}
                        onChange={field.onChange}
                        onSelect={(details) => {
                          field.onChange(details.formatted_address);
                          setDeliveryCoords({
                            lat: details.lat,
                            lng: details.lng,
                            placeId: details.place_id
                          });
                        }}
                        placeholder={t("orders.deliveryAddressFull") || "Полный адрес (улица, дом, ориентир)"}
                        icon={<MapPin className="w-4 h-4" />}
                        className="bg-background"
                      />
                    </FormControl>
                    <p className="text-xs text-muted-foreground mt-1">
                      Начните вводить адрес для автоподсказок Google
                    </p>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            {/* Route Map */}
            {pickupCity && deliveryCity && pickupCity !== deliveryCity && (
              <Collapsible open={showRouteMap} onOpenChange={setShowRouteMap}>
                <CollapsibleTrigger asChild>
                  <Button 
                    type="button" 
                    variant="outline" 
                    className="w-full h-12 gap-2 apple-button glass-morphism border-primary/20 hover:border-primary/40"
                  >
                    <Route className="w-5 h-5 text-primary" />
                    <span className="font-medium">{t("map.showOnMap")}</span>
                    <Badge variant="secondary" className="ml-2">
                      {t("map.optimalRoute")}
                    </Badge>
                  </Button>
                </CollapsibleTrigger>
                <CollapsibleContent className="mt-4 spring-bounce">
                  <OrderRouteMap 
                    pickupCity={pickupCity} 
                    deliveryCity={deliveryCity}
                    className="shadow-xl"
                  />
                </CollapsibleContent>
              </Collapsible>
            )}

            {/* International Route Banner + Incoterms */}
            {isInternational && (
              <div className="rounded-xl border border-blue-200 bg-blue-50 dark:bg-blue-950/30 dark:border-blue-800 p-4 space-y-3 animate-fade-in">
                <div className="flex items-center gap-2">
                  <Globe className="w-5 h-5 text-blue-600" />
                  <span className="font-semibold text-blue-700 dark:text-blue-400">Международная перевозка</span>
                  <Badge className="bg-blue-600 text-white text-xs ml-auto">
                    {routeData[pickupRegion]?.flag} {routeData[pickupRegion] ? t(routeData[pickupRegion].nameKey) : ""} → {routeData[deliveryRegion]?.flag} {routeData[deliveryRegion] ? t(routeData[deliveryRegion].nameKey) : ""}
                  </Badge>
                </div>
                <p className="text-sm text-blue-600 dark:text-blue-300">
                  Для международных перевозок потребуются CMR накладная, таможенная декларация и сертификат происхождения.
                </p>
                {/* Incoterms */}
                <div className="space-y-1.5">
                  <label className="text-sm font-medium text-blue-700 dark:text-blue-300">
                    Условия поставки (Incoterms) — необязательно
                  </label>
                  <Select value={incoterms} onValueChange={setIncoterms}>
                    <SelectTrigger className="bg-white dark:bg-blue-950/50 border-blue-200">
                      <SelectValue placeholder="Выберите Incoterms..." />
                    </SelectTrigger>
                    <SelectContent>
                      {INCOTERMS_OPTIONS.map(opt => (
                        <SelectItem key={opt.value} value={opt.value}>
                          <span className="font-mono font-semibold">{opt.value}</span>
                          <span className="text-muted-foreground ml-2 text-xs">— {opt.label.split('—')[1]?.trim()}</span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid grid-cols-3 gap-2 text-xs text-blue-600 dark:text-blue-400">
                  <div className="flex items-center gap-1.5"><FileText className="w-3.5 h-3.5" />CMR накладная</div>
                  <div className="flex items-center gap-1.5"><Shield className="w-3.5 h-3.5" />Тамож. декларация</div>
                  <div className="flex items-center gap-1.5"><Award className="w-3.5 h-3.5" />Серт. происхождения</div>
                </div>
              </div>
            )}

            {/* Cargo Insurance */}
            <CargoInsurance
              isInternational={isInternational}
              onInsuranceChange={setInsuranceData}
            />

            {/* Date Picker and Price */}
            <div className="grid md:grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="pickup_date"
                render={({ field }) => (
                  <FormItem className="flex flex-col">
                    <FormLabel>{t("orders.pickupDate")} *</FormLabel>
                    <Popover>
                      <PopoverTrigger asChild>
                        <FormControl>
                          <Button
                            variant="outline"
                            className={cn(
                              "w-full pl-3 text-left font-normal",
                              !field.value && "text-muted-foreground"
                            )}
                          >
                            {field.value ? (
                              format(field.value, "PPP", { locale: getDateLocale() })
                            ) : (
                              <span>{t("orders.pickupDate")}</span>
                            )}
                            <CalendarIcon className="ml-auto h-4 w-4 opacity-50" />
                          </Button>
                        </FormControl>
                      </PopoverTrigger>
                      <PopoverContent className="w-auto p-0" align="start">
                        <Calendar
                          mode="single"
                          selected={field.value}
                          onSelect={field.onChange}
                          disabled={(date) => date < new Date()}
                          initialFocus
                          className="p-3 pointer-events-auto"
                        />
                      </PopoverContent>
                    </Popover>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {/* Price Calculator */}
              <PriceCalculator
                pickupRegion={pickupRegion}
                deliveryRegion={deliveryRegion}
                vehicleType={vehicleType}
                weightKg={parseFloat(form.watch("weight") || "0") || 0}
                isColdChain={coldChainData !== null}
                isAdr={adrData !== null}
                isInternational={isInternational}
                onApply={(price) => form.setValue("client_price", String(price))}
              />

              <FormField
                control={form.control}
                name="client_price"
                render={({ field }) => (
                  <FormItem>
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <FormLabel>{t("orders.clientPrice")} ({currencyInfo.symbol})</FormLabel>
                      <div className="flex items-center gap-1.5">
                        {suggestedCurrency && (
                          <button
                            type="button"
                            onClick={() => setCurrency(suggestedCurrency)}
                            className="flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-700 hover:bg-blue-200 dark:hover:bg-blue-800 transition-colors"
                          >
                            {CURRENCIES[suggestedCurrency].flag} Использовать {suggestedCurrency}?
                          </button>
                        )}
                        <CurrencySwitcher />
                      </div>
                    </div>
                    <FormControl>
                      <Input
                        type="number"
                        placeholder="1 000 000"
                        {...field}
                      />
                    </FormControl>
                    <p className="text-xs text-muted-foreground">
                      {t("orders.priceHint")}
                    </p>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="client_phone"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Телефон для связи *</FormLabel>
                    <FormControl>
                      <Input
                        type="tel"
                        placeholder="+998 90 123 45 67"
                        {...field}
                      />
                    </FormControl>
                    <p className="text-xs text-muted-foreground">
                      Обязательно — перевозчик свяжется с вами по этому номеру
                    </p>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            {/* Cargo Images */}
            <div className="space-y-2">
              <FormLabel>{t("orders.cargoPhoto")}</FormLabel>
              <CargoImageUpload
                images={cargoImages}
                onImagesChange={setCargoImages}
                maxImages={5}
              />
            </div>

            {/* Promo Code Section */}
            <div className="space-y-2">
              <FormLabel className="flex items-center gap-2">
                <Tag className="w-4 h-4" />
                {t("promo.title")}
              </FormLabel>
              
              {appliedPromo ? (
                <div className="flex items-center gap-2 p-3 bg-primary/10 rounded-lg border border-primary/20 animate-scale-in">
                  <Check className="w-5 h-5 text-primary" />
                  <div className="flex-1">
                    <div className="flex items-center gap-2">
                      <Badge variant="secondary">{appliedPromo.code}</Badge>
                      <span className="text-sm font-medium text-primary">
                        {getDiscountText()}
                      </span>
                    </div>
                    {appliedPromo.description && (
                      <p className="text-xs text-muted-foreground mt-1">
                        {appliedPromo.description}
                      </p>
                    )}
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={removePromo}
                    className="h-8 w-8"
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              ) : (
                <div className="flex gap-2">
                  <Input
                    placeholder={t("promo.title")}
                    value={promoCode}
                    onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                    className="flex-1"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    onClick={applyPromoCode}
                    disabled={promoLoading || !promoCode.trim()}
                  >
                    {promoLoading ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      t("promo.apply")
                    )}
                  </Button>
                </div>
              )}
              
              {promoError && (
                <p className="text-sm text-destructive animate-fade-in">{promoError}</p>
              )}
            </div>

            {/* Description */}
            <FormField
              control={form.control}
              name="description"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t("orders.comment")}</FormLabel>
                  <FormControl>
                    <Textarea 
                      placeholder={t("orders.description")}
                      className="resize-none"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <Button 
              type="submit" 
              className="w-full h-12 text-base font-medium transition-all hover:scale-[1.02]" 
              disabled={loading}
            >
              {loading ? (
                <>
                  <Loader2 className="w-5 h-5 mr-2 animate-spin" />
                  {t("common.loading")}
                </>
              ) : (
                <>
                  <Truck className="w-5 h-5 mr-2" />
                  {t("orders.create")}
                </>
              )}
            </Button>
          </form>
        </Form>
      </CardContent>
    </Card>
  );
};
