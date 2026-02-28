/**
 * OrderTemplates — сохранение и загрузка шаблонов заказов
 *
 * Показывается сверху формы создания заказа.
 * Клиент может: сохранить текущий заполненный маршрут как шаблон,
 * загрузить сохранённый шаблон (авто-заполнение полей) или удалить его.
 */
import { useState, useEffect } from "react";
import { BookmarkPlus, BookOpen, Trash2, ChevronDown, ChevronUp, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { useFirebaseAuth } from "@/contexts/FirebaseAuthContext";
import { cn } from "@/lib/utils";

export interface TemplateData {
  cargo_type?: string;
  pickup_region?: string;
  pickup_city?: string;
  pickup_address?: string;
  delivery_region?: string;
  delivery_city?: string;
  delivery_address?: string;
  vehicle_type?: string;
  weight?: string;
  description?: string;
}

interface Template extends TemplateData {
  id: string;
  name: string;
  created_at: string;
}

interface OrderTemplatesProps {
  /** Current form values for saving */
  current: TemplateData;
  /** Called when user loads a template */
  onLoad: (data: TemplateData) => void;
}

export const OrderTemplates = ({ current, onLoad }: OrderTemplatesProps) => {
  const { user } = useFirebaseAuth();
  const [templates, setTemplates] = useState<Template[]>([]);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [templateName, setTemplateName] = useState("");
  const [showSaveForm, setShowSaveForm] = useState(false);
  const [savedId, setSavedId] = useState<string | null>(null);

  const fetchTemplates = async () => {
    if (!user) return;
    const { data } = await supabase
      .from("order_templates")
      .select("*")
      .eq("client_id", user.uid ?? user.id)
      .order("created_at", { ascending: false });
    setTemplates(data || []);
  };

  useEffect(() => {
    fetchTemplates();
  }, [user?.uid]);

  const handleSave = async () => {
    if (!user || !templateName.trim()) return;
    setSaving(true);
    const { data } = await supabase
      .from("order_templates")
      .insert({
        client_id:        user.uid ?? user.id,
        name:             templateName.trim(),
        cargo_type:       current.cargo_type || null,
        pickup_region:    current.pickup_region || null,
        pickup_city:      current.pickup_city || null,
        pickup_address:   current.pickup_address || null,
        delivery_region:  current.delivery_region || null,
        delivery_city:    current.delivery_city || null,
        delivery_address: current.delivery_address || null,
        vehicle_type:     current.vehicle_type || null,
        weight:           current.weight ? parseFloat(current.weight) : null,
        description:      current.description || null,
      })
      .select()
      .single();

    if (data) {
      setSavedId(data.id);
      setTimeout(() => setSavedId(null), 2000);
      setTemplateName("");
      setShowSaveForm(false);
      await fetchTemplates();
    }
    setSaving(false);
  };

  const handleDelete = async (id: string) => {
    await supabase.from("order_templates").delete().eq("id", id);
    setTemplates(prev => prev.filter(t => t.id !== id));
  };

  const handleLoad = (tpl: Template) => {
    onLoad({
      cargo_type:       tpl.cargo_type,
      pickup_region:    tpl.pickup_region,
      pickup_city:      tpl.pickup_city,
      pickup_address:   tpl.pickup_address,
      delivery_region:  tpl.delivery_region,
      delivery_city:    tpl.delivery_city,
      delivery_address: tpl.delivery_address,
      vehicle_type:     tpl.vehicle_type,
      weight:           tpl.weight != null ? String(tpl.weight) : undefined,
      description:      tpl.description,
    });
    setOpen(false);
  };

  const hasCurrentData = !!(current.pickup_region || current.delivery_region || current.cargo_type);

  return (
    <div className="rounded-xl border border-border bg-muted/20 overflow-hidden">
      {/* Toggle header */}
      <button
        type="button"
        onClick={() => setOpen(v => !v)}
        className="w-full flex items-center gap-2 px-4 py-3 text-left hover:bg-muted/40 transition-colors"
      >
        <BookOpen className="w-4 h-4 text-primary shrink-0" />
        <span className="text-sm font-medium flex-1">Шаблоны маршрутов</span>
        {templates.length > 0 && (
          <span className="text-[10px] font-semibold bg-primary/10 text-primary px-2 py-0.5 rounded-full">
            {templates.length}
          </span>
        )}
        {open ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
      </button>

      {open && (
        <div className="px-4 pb-4 space-y-3 border-t border-border">
          {/* Saved templates list */}
          {templates.length === 0 ? (
            <p className="text-xs text-muted-foreground pt-3 text-center">
              Нет сохранённых маршрутов
            </p>
          ) : (
            <div className="space-y-2 pt-3">
              {templates.map(tpl => (
                <div
                  key={tpl.id}
                  className="flex items-center gap-2 p-2.5 rounded-lg border border-border hover:border-primary/40 transition-colors bg-background"
                >
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold truncate">{tpl.name}</p>
                    {(tpl.pickup_address || tpl.delivery_address) && (
                      <p className="text-[10px] text-muted-foreground truncate">
                        {tpl.pickup_address} → {tpl.delivery_address}
                      </p>
                    )}
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 px-2 text-xs shrink-0"
                    onClick={() => handleLoad(tpl)}
                  >
                    Загрузить
                  </Button>
                  <button
                    type="button"
                    onClick={() => handleDelete(tpl.id)}
                    className="w-7 h-7 flex items-center justify-center rounded-full text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Save current as template */}
          {hasCurrentData && (
            <>
              {!showSaveForm ? (
                <button
                  type="button"
                  onClick={() => setShowSaveForm(true)}
                  className="w-full flex items-center justify-center gap-1.5 text-xs text-primary hover:text-primary/80 py-1.5 border border-dashed border-primary/40 rounded-lg hover:bg-primary/5 transition-colors"
                >
                  <BookmarkPlus className="w-3.5 h-3.5" />
                  Сохранить текущий маршрут как шаблон
                </button>
              ) : (
                <div className="flex gap-2">
                  <Input
                    placeholder="Название (напр. Ташкент → Алматы)"
                    value={templateName}
                    onChange={e => setTemplateName(e.target.value)}
                    className="h-8 text-sm"
                    onKeyDown={e => e.key === "Enter" && handleSave()}
                    autoFocus
                  />
                  <Button
                    type="button"
                    size="sm"
                    className={cn("h-8 px-3", savedId ? "bg-green-600 hover:bg-green-600" : "")}
                    onClick={handleSave}
                    disabled={saving || !templateName.trim()}
                  >
                    {savedId ? <Check className="w-4 h-4" /> : saving ? "…" : "Сохранить"}
                  </Button>
                  <button
                    type="button"
                    onClick={() => { setShowSaveForm(false); setTemplateName(""); }}
                    className="h-8 px-2 text-muted-foreground hover:text-foreground text-sm"
                  >
                    ✕
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
};
