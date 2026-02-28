/**
 * DeliveryProofUpload — driver-side delivery photo confirmation.
 *
 * Security:
 *  • Only the carrier of the deal can upload (verified via deal.carrier_id)
 *  • Upload is disabled once a photo already exists (immutable proof)
 *  • File stored at proof/{dealId}/{userId}-{timestamp}.{ext} — unique path
 *  • deals.proof_photo_url is updated via Supabase; clients see it via real-time subscription
 */

import { useState, useRef, useEffect } from "react";
import { Camera, CheckCircle2, RefreshCw, X, Upload, ImageIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useFirebaseAuth } from "@/contexts/FirebaseAuthContext";

interface Props {
  dealId:  string;
  /** Carrier's user ID — used to guard the upload */
  carrierId: string;
  /** Called after successful upload with the public URL */
  onUploaded?: (url: string) => void;
}

const MAX_SIZE_MB = 15;

export const DeliveryProofUpload = ({ dealId, carrierId, onUploaded }: Props) => {
  const { user } = useFirebaseAuth();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [existingUrl, setExistingUrl] = useState<string | null>(null);
  const [preview,     setPreview]     = useState<string | null>(null);
  const [file,        setFile]        = useState<File | null>(null);
  const [uploading,   setUploading]   = useState(false);
  const [savedAt,     setSavedAt]     = useState<string | null>(null);
  const [error,       setError]       = useState<string | null>(null);

  /* ── Load existing proof on mount ───────────────────────────── */
  useEffect(() => {
    supabase
      .from("deals")
      .select("proof_photo_url, updated_at")
      .eq("id", dealId)
      .single()
      .then(({ data }) => {
        if (data?.proof_photo_url) {
          setExistingUrl(data.proof_photo_url);
          setSavedAt(data.updated_at);
        }
      });
  }, [dealId]);

  const isOwnDeal = user?.uid === carrierId || user?.id === carrierId;

  /* ── File selected ───────────────────────────────────────────── */
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setError(null);

    if (!f.type.startsWith("image/")) {
      setError("Выберите изображение (JPG, PNG, HEIC)");
      return;
    }
    if (f.size > MAX_SIZE_MB * 1024 * 1024) {
      setError(`Файл слишком большой (максимум ${MAX_SIZE_MB} МБ)`);
      return;
    }

    setFile(f);
    const reader = new FileReader();
    reader.onloadend = () => setPreview(reader.result as string);
    reader.readAsDataURL(f);
  };

  /* ── Upload ──────────────────────────────────────────────────── */
  const handleUpload = async () => {
    if (!file || !user) return;
    setUploading(true);
    setError(null);

    try {
      const uid  = user.uid ?? user.id;
      const ext  = file.name.split(".").pop() ?? "jpg";
      const path = `proof/${dealId}/${uid}-${Date.now()}.${ext}`;

      const { error: upErr } = await supabase.storage
        .from("cargo-images")
        .upload(path, file, { upsert: false });

      if (upErr) throw upErr;

      const { data: urlData } = supabase.storage
        .from("cargo-images")
        .getPublicUrl(path);

      const publicUrl = urlData.publicUrl;

      const { error: dbErr } = await supabase
        .from("deals")
        .update({ proof_photo_url: publicUrl })
        .eq("id", dealId);

      if (dbErr) throw dbErr;

      setExistingUrl(publicUrl);
      setSavedAt(new Date().toISOString());
      setPreview(null);
      setFile(null);
      onUploaded?.(publicUrl);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Ошибка загрузки");
    } finally {
      setUploading(false);
    }
  };

  /* ── Discard preview ─────────────────────────────────────────── */
  const handleDiscard = () => {
    setPreview(null);
    setFile(null);
    setError(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  /* ════════════════════════════════════════════════════════════ */
  /* ALREADY UPLOADED — immutable proof */
  if (existingUrl) {
    return (
      <div className="rounded-2xl overflow-hidden border border-green-200 dark:border-green-800 bg-green-50/50 dark:bg-green-900/10">
        {/* Header */}
        <div className="flex items-center gap-2 px-4 py-3 border-b border-green-200 dark:border-green-800">
          <CheckCircle2 className="w-4 h-4 text-green-600 dark:text-green-400 shrink-0" />
          <span className="text-sm font-semibold text-green-700 dark:text-green-400">Фото подтверждение сохранено</span>
          {savedAt && (
            <span className="ml-auto text-[10px] text-muted-foreground">
              {new Date(savedAt).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })}
            </span>
          )}
        </div>
        {/* Thumbnail — clickable */}
        <a href={existingUrl} target="_blank" rel="noopener noreferrer">
          <img
            src={existingUrl}
            alt="Фото доставки"
            className="w-full object-cover max-h-48"
          />
        </a>
        <p className="text-[10px] text-muted-foreground text-center py-2 px-4">
          Фото является доказательством доставки и не может быть изменено
        </p>
      </div>
    );
  }

  /* NOT UPLOADED YET */
  if (!isOwnDeal) return null; // client/others don't see upload UI

  return (
    <div className="rounded-2xl border border-border bg-muted/20 overflow-hidden">
      {/* Header */}
      <div className="flex items-center gap-2 px-4 py-3 border-b border-border">
        <Camera className="w-4 h-4 text-primary shrink-0" />
        <span className="text-sm font-semibold">Фото подтверждение доставки</span>
        <span className="ml-1 text-[10px] bg-destructive/10 text-destructive px-1.5 py-0.5 rounded font-medium">обязательно</span>
      </div>

      <div className="p-4 space-y-3">
        {/* Preview */}
        {preview ? (
          <div className="relative rounded-xl overflow-hidden border border-border">
            <img src={preview} alt="Preview" className="w-full object-cover max-h-56" />
            <button
              onClick={handleDiscard}
              className="absolute top-2 right-2 w-7 h-7 bg-black/60 rounded-full flex items-center justify-center"
            >
              <X className="w-3.5 h-3.5 text-white" />
            </button>
          </div>
        ) : (
          /* Upload area */
          <button
            onClick={() => fileInputRef.current?.click()}
            className="w-full rounded-xl border-2 border-dashed border-primary/30 bg-primary/5 hover:bg-primary/10 transition-colors py-6 flex flex-col items-center gap-2 active:scale-[.98]"
          >
            <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center">
              <ImageIcon className="w-6 h-6 text-primary" />
            </div>
            <p className="text-sm font-semibold text-foreground">Сфотографировать доставку</p>
            <p className="text-xs text-muted-foreground">Нажмите для съёмки или выбора из галереи</p>
          </button>
        )}

        {/* Hidden file input — camera on mobile */}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={handleFileChange}
        />

        {/* Error */}
        {error && (
          <p className="text-xs text-destructive bg-destructive/10 rounded-lg px-3 py-2">{error}</p>
        )}

        {/* Action buttons */}
        {preview && (
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              className="flex-1"
              onClick={handleDiscard}
              disabled={uploading}
            >
              <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
              Переснять
            </Button>
            <Button
              size="sm"
              className="flex-1 bg-green-600 hover:bg-green-700 text-white"
              onClick={handleUpload}
              disabled={uploading}
            >
              {uploading ? (
                <><RefreshCw className="w-3.5 h-3.5 mr-1.5 animate-spin" />Загрузка…</>
              ) : (
                <><Upload className="w-3.5 h-3.5 mr-1.5" />Подтвердить</>
              )}
            </Button>
          </div>
        )}

        <p className="text-[10px] text-muted-foreground text-center">
          После отправки фото нельзя удалить — оно служит доказательством для обеих сторон
        </p>
      </div>
    </div>
  );
};
