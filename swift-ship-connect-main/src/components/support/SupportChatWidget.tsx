import { useState, useEffect, useRef } from "react";
import { format } from "date-fns";
import { ru } from "date-fns/locale";
import {
  Send, Loader2, Bot, X, Headphones, Paperclip,
  FileImage, FileVideo, File as FileIcon, Circle,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Input } from "@/components/ui/input";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";

interface SupportMessage {
  id: string;
  chat_id: string;
  sender_id: string;
  content: string;
  file_url: string | null;
  is_system: boolean;
  created_at: string;
}

const IMAGE_EXTS = ["jpg", "jpeg", "png", "gif", "webp", "bmp", "svg", "heic", "avif"];
const VIDEO_EXTS = ["mp4", "webm", "ogg", "mov", "avi", "mkv", "3gp"];

const getFileType = (urlOrName: string): "image" | "video" | "file" => {
  const ext = urlOrName.split("?")[0].split(".").pop()?.toLowerCase() || "";
  if (IMAGE_EXTS.includes(ext)) return "image";
  if (VIDEO_EXTS.includes(ext)) return "video";
  return "file";
};

const getFileName = (url: string): string => {
  const raw = url.split("/").pop()?.split("?")[0] || "Файл";
  return raw.replace(/^\d{13,}-/, "");
};

const isOnlineHours = () => {
  const h = new Date().getHours();
  return h >= 9 && h < 20;
};

/** Returns 'missing_table' | 'missing_column' | 'other' | null */
const classifySupabaseError = (err: unknown): "missing_table" | "missing_column" | "other" | null => {
  if (!err) return null;
  const code   = (err as any)?.code   ?? "";
  const status = (err as any)?.status ?? 0;
  if (code === "42P01" || code === "PGRST200") return "missing_table";   // table doesn't exist
  if (code === "PGRST204" || code === "42703")  return "missing_column"; // column doesn't exist
  if (status === 404) return "missing_table";
  return "other";
};

export const SupportChatWidget = () => {
  const { user } = useAuth();
  const [isOpen, setIsOpen] = useState(false);
  const [chatId, setChatId] = useState<string | null>(null);
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [newMessage, setNewMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [dbError, setDbError] = useState(false);
  const [schemaError, setSchemaError] = useState<string | null>(null); // column missing
  const bottomRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Listen for sidebar toggle event
  useEffect(() => {
    const handler = () => setIsOpen((prev) => !prev);
    window.addEventListener("toggleSupportChat", handler);
    return () => window.removeEventListener("toggleSupportChat", handler);
  }, []);

  // Init chat when opened - wait until user.id is available
  useEffect(() => {
    if (!isOpen || !user?.id || chatId) return;
    initChat();
  }, [isOpen, user?.id]);

  const initChat = async () => {
    if (!user?.id) return;
    setLoading(true);
    setDbError(false);
    setSchemaError(null);

    // Use maybeSingle() so 0 rows returns null (not 406 error)
    const { data: existing, error: fetchError } = await supabase
      .from("support_chats")
      .select("id")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    // Real DB error — show migration notice
    if (fetchError) {
      const kind = classifySupabaseError(fetchError);
      console.error("Support chat fetch error:", fetchError);
      if (kind === "missing_table") { setDbError(true); setLoading(false); return; }
      setLoading(false);
      return;
    }

    let id: string;

    if (existing) {
      id = existing.id;
    } else {
      // No chat yet — create one
      const { data: created, error: createError } = await supabase
        .from("support_chats")
        .insert({ user_id: user.id, subject: "Обращение в поддержку" })
        .select("id")
        .single();

      if (createError || !created) {
        const kind = classifySupabaseError(createError);
        console.error("Support chat create error:", createError);
        if (kind === "missing_table") setDbError(true);
        setLoading(false);
        return;
      }
      id = created.id;

      // Insert welcome system message — check for table-not-found
      const { error: msgError } = await supabase.from("support_messages").insert({
        chat_id: id,
        sender_id: "system",
        content:
          "Здравствуйте! Добро пожаловать в службу поддержки Asloguz. Опишите вашу проблему, и мы постараемся помочь как можно скорее.",
        is_system: true,
      });

      if (msgError) {
        const kind = classifySupabaseError(msgError);
        console.error("support_messages insert error:", msgError);
        if (kind === "missing_table") { setDbError(true); setLoading(false); return; }
        if (kind === "missing_column") {
          setSchemaError((msgError as any)?.message ?? "Отсутствует колонка в таблице. Запустите SQL-миграцию.");
          setLoading(false);
          return;
        }
      }
    }

    setChatId(id);

    const { data: msgs, error: msgsError } = await supabase
      .from("support_messages")
      .select("*")
      .eq("chat_id", id)
      .order("created_at", { ascending: true });

    if (msgsError) {
      const kind = classifySupabaseError(msgsError);
      console.error("support_messages fetch error:", msgsError);
      if (kind === "missing_table") { setDbError(true); setLoading(false); return; }
    }

    setMessages(msgs || []);
    setLoading(false);
  };

  // Realtime subscription
  useEffect(() => {
    if (!chatId) return;
    const channel = supabase
      .channel(`support-widget-${chatId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "support_messages",
          filter: `chat_id=eq.${chatId}`,
        },
        (payload) => {
          const msg = payload.new as SupportMessage;
          setMessages((prev) => {
            if (prev.find((m) => m.id === msg.id)) return prev;
            return [...prev, msg];
          });
          if (!isOpen && msg.sender_id !== user?.id && !msg.is_system) {
            setUnreadCount((prev) => prev + 1);
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [chatId, isOpen, user?.id]);

  // Scroll to bottom
  useEffect(() => {
    if (isOpen) {
      bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, isOpen]);

  // Clear unread when opened
  useEffect(() => {
    if (isOpen) setUnreadCount(0);
  }, [isOpen]);

  const uploadFile = async (file: File): Promise<string | null> => {
    if (!chatId) return null;
    const safeName = file.name.replace(/[^a-zA-Z0-9._\-\u0400-\u04FF]/g, "_");
    const path = `support/${chatId}/${Date.now()}-${safeName}`;
    const { error } = await supabase.storage
      .from("chat-files")
      .upload(path, file, { upsert: true });
    if (error) {
      console.error("Upload error:", error);
      return null;
    }
    const { data } = supabase.storage.from("chat-files").getPublicUrl(path);
    return data.publicUrl;
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.id || !chatId || (!newMessage.trim() && !selectedFile)) return;

    setSending(true);
    let fileUrl: string | null = null;
    let content = newMessage.trim();

    if (selectedFile) {
      setUploading(true);
      fileUrl = await uploadFile(selectedFile);
      setUploading(false);
      if (!content) {
        const ft = getFileType(selectedFile.name);
        content =
          ft === "image" ? "📷 Фото" : ft === "video" ? "📹 Видео" : `📎 ${selectedFile.name}`;
      }
    }

    const { error: sendError } = await supabase.from("support_messages").insert({
      chat_id: chatId,
      sender_id: user.id,
      content,
      file_url: fileUrl,
      is_system: false,
    });

    if (sendError) {
      const kind = classifySupabaseError(sendError);
      console.error("Send message error:", sendError);
      if (kind === "missing_table")  setDbError(true);
      if (kind === "missing_column") setSchemaError((sendError as any)?.message ?? "Отсутствует колонка. Запустите SQL-миграцию.");
      setSending(false);
      return;
    }

    await supabase
      .from("support_chats")
      .update({ updated_at: new Date().toISOString() })
      .eq("id", chatId);

    setSending(false);
    setNewMessage("");
    setSelectedFile(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const renderMedia = (url: string) => {
    const type = getFileType(url);
    if (type === "image") {
      return (
        <a href={url} target="_blank" rel="noopener noreferrer">
          <img
            src={url}
            alt="Изображение"
            className="mt-1.5 max-w-[200px] rounded-xl cursor-pointer hover:opacity-90 transition-opacity object-cover"
          />
        </a>
      );
    }
    if (type === "video") {
      return (
        <video
          src={url}
          controls
          className="mt-1.5 max-w-[200px] rounded-xl"
          preload="metadata"
        />
      );
    }
    return (
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-1.5 flex items-center gap-1.5 text-xs underline opacity-80 hover:opacity-100 transition-opacity"
      >
        <FileIcon className="w-3.5 h-3.5 shrink-0" />
        {getFileName(url)}
      </a>
    );
  };

  const online = isOnlineHours();
  if (!user?.id) return null;

  return (
    <>
      {/* Toggle button */}
      {!isOpen && (
        <button
          onClick={() => setIsOpen(true)}
          className="fixed bottom-24 right-6 z-50 h-14 w-14 rounded-full shadow-xl flex items-center justify-center bg-emerald-600 hover:bg-emerald-700 active:scale-95 transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:ring-offset-2"
          aria-label="Открыть чат поддержки"
        >
          <Headphones className="w-6 h-6 text-white" />
          {unreadCount > 0 && (
            <span className="absolute -top-1 -right-1 h-5 min-w-5 px-1 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center border-2 border-background">
              {unreadCount > 9 ? "9+" : unreadCount}
            </span>
          )}
        </button>
      )}

      {/* Chat panel */}
      {isOpen && (
        <div className="fixed bottom-6 right-6 z-50 w-[340px] sm:w-[380px] flex flex-col rounded-2xl shadow-2xl border border-border overflow-hidden bg-background animate-in slide-in-from-bottom-4 duration-300">
          {/* Header */}
          <div className="flex items-center gap-3 px-4 py-3 bg-emerald-600 text-white shrink-0">
            <div className="w-9 h-9 rounded-full bg-white/20 flex items-center justify-center shrink-0">
              <Headphones className="w-5 h-5" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="font-semibold text-sm leading-none mb-0.5">Служба поддержки</p>
              <div className="flex items-center gap-1.5">
                <Circle
                  className={cn(
                    "w-2 h-2",
                    online
                      ? "fill-green-300 text-green-300"
                      : "fill-gray-400 text-gray-400"
                  )}
                />
                <span className="text-xs opacity-90">
                  {online ? "Онлайн • 9:00–20:00" : "Оффлайн • ответим утром"}
                </span>
              </div>
            </div>
            <button
              onClick={() => setIsOpen(false)}
              className="h-8 w-8 flex items-center justify-center rounded-full hover:bg-white/20 transition-colors focus:outline-none"
              aria-label="Закрыть чат"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Messages */}
          <ScrollArea className="h-72 bg-muted/10">
            <div className="px-3 py-3 space-y-3">
              {dbError ? (
                <div className="flex flex-col items-center justify-center py-8 text-center gap-3">
                  <div className="w-12 h-12 rounded-full bg-amber-100 dark:bg-amber-900/30 flex items-center justify-center">
                    <Headphones className="w-6 h-6 text-amber-600" />
                  </div>
                  <div>
                    <p className="text-sm font-medium">Настройка БД не завершена</p>
                    <p className="text-xs text-muted-foreground mt-1">
                      Запустите SQL-скрипт в Supabase Dashboard
                    </p>
                    <p className="text-xs font-mono bg-muted rounded px-2 py-1 inline-block mt-2 break-all">
                      20260226000001_support_chat_setup.sql
                    </p>
                  </div>
                  <button
                    onClick={() => { setChatId(null); initChat(); }}
                    className="text-xs text-emerald-600 underline"
                  >
                    Повторить попытку
                  </button>
                </div>
              ) : schemaError ? (
                <div className="flex flex-col items-center justify-center py-8 text-center gap-3">
                  <div className="w-12 h-12 rounded-full bg-red-100 dark:bg-red-900/30 flex items-center justify-center">
                    <Headphones className="w-6 h-6 text-red-500" />
                  </div>
                  <div>
                    <p className="text-sm font-medium">Нужно обновить БД</p>
                    <p className="text-xs text-muted-foreground mt-1">
                      Запустите миграцию чтобы добавить недостающие колонки:
                    </p>
                    <p className="text-xs font-mono bg-muted rounded px-2 py-1 inline-block mt-2 break-all">
                      20260226000001_support_chat_setup.sql
                    </p>
                    <p className="text-[10px] text-red-500 mt-1 opacity-70">{schemaError}</p>
                  </div>
                  <button
                    onClick={() => { setChatId(null); setSchemaError(null); initChat(); }}
                    className="text-xs text-emerald-600 underline"
                  >
                    Повторить попытку
                  </button>
                </div>
              ) : loading ? (
                <div className="flex items-center justify-center py-10">
                  <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
                </div>
              ) : (
                <>
                  {messages.map((msg) => {
                    const isOwn = msg.sender_id === user?.id;

                    if (msg.is_system) {
                      return (
                        <div key={msg.id} className="flex justify-center">
                          <div className="flex items-start gap-1.5 px-3 py-2 rounded-2xl bg-muted text-muted-foreground text-xs max-w-[90%] text-center">
                            <Bot className="w-3 h-3 shrink-0 mt-0.5" />
                            <span>{msg.content}</span>
                          </div>
                        </div>
                      );
                    }

                    return (
                      <div key={msg.id} className={cn("flex gap-2", isOwn && "flex-row-reverse")}>
                        <Avatar className="w-7 h-7 shrink-0 mt-1">
                          <AvatarFallback
                            className={cn(
                              "text-xs font-medium",
                              isOwn
                                ? "bg-primary/20 text-primary"
                                : "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400"
                            )}
                          >
                            {isOwn ? user?.email?.charAt(0).toUpperCase() : "П"}
                          </AvatarFallback>
                        </Avatar>
                        <div
                          className={cn(
                            "max-w-[72%] flex flex-col",
                            isOwn ? "items-end" : "items-start"
                          )}
                        >
                          <div
                            className={cn(
                              "rounded-2xl px-3 py-2 text-sm",
                              isOwn
                                ? "bg-primary text-primary-foreground rounded-tr-sm"
                                : "bg-card border rounded-tl-sm"
                            )}
                          >
                            {!isOwn && (
                              <p className="text-[10px] font-semibold mb-0.5 opacity-60 uppercase tracking-wide">
                                Поддержка
                              </p>
                            )}
                            {msg.content &&
                              !["📷 Фото", "📹 Видео"].includes(msg.content) &&
                              !msg.content.startsWith("📎") && (
                                <p className="text-sm whitespace-pre-wrap break-words leading-snug">
                                  {msg.content}
                                </p>
                              )}
                            {msg.file_url && renderMedia(msg.file_url)}
                          </div>
                          <p
                            className={cn(
                              "text-[10px] text-muted-foreground mt-0.5",
                              isOwn && "text-right"
                            )}
                          >
                            {format(new Date(msg.created_at), "HH:mm", { locale: ru })}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                  <div ref={bottomRef} />
                </>
              )}
            </div>
          </ScrollArea>

          {/* File preview */}
          {selectedFile && (
            <div className="px-3 py-2 border-t bg-muted/20 flex items-center gap-2 shrink-0">
              {selectedFile.type.startsWith("image/") ? (
                <FileImage className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : selectedFile.type.startsWith("video/") ? (
                <FileVideo className="w-4 h-4 text-blue-500 shrink-0" />
              ) : (
                <FileIcon className="w-4 h-4 text-muted-foreground shrink-0" />
              )}
              <span className="text-xs truncate flex-1 text-muted-foreground">
                {selectedFile.name}
              </span>
              <button
                type="button"
                onClick={() => {
                  setSelectedFile(null);
                  if (fileInputRef.current) fileInputRef.current.value = "";
                }}
                className="h-5 w-5 flex items-center justify-center rounded hover:bg-muted transition-colors"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          )}

          {/* Input */}
          <form
            onSubmit={handleSend}
            className="flex items-center gap-2 px-3 py-3 border-t bg-background shrink-0"
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,video/*,.pdf,.doc,.docx,.xls,.xlsx,.zip,.rar,.txt,.csv"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) setSelectedFile(f);
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={sending || uploading || dbError || !!schemaError}
              className="h-8 w-8 flex items-center justify-center rounded-lg hover:bg-muted transition-colors text-muted-foreground hover:text-foreground disabled:opacity-50 shrink-0"
              title="Прикрепить файл (фото, видео, документ)"
            >
              <Paperclip className="w-4 h-4" />
            </button>
            <Input
              value={newMessage}
              onChange={(e) => setNewMessage(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  handleSend(e as unknown as React.FormEvent);
                }
              }}
              placeholder={dbError || schemaError ? "Требуется обновление БД..." : "Написать в поддержку..."}
              disabled={sending || uploading || dbError || !!schemaError}
              className="flex-1 h-8 text-sm bg-muted/30 border-0 focus-visible:ring-1"
            />
            <button
              type="submit"
              disabled={(!newMessage.trim() && !selectedFile) || sending || uploading}
              className="h-8 w-8 flex items-center justify-center rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white transition-colors disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
              aria-label="Отправить"
            >
              {sending || uploading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Send className="w-3.5 h-3.5" />
              )}
            </button>
          </form>
        </div>
      )}
    </>
  );
};
