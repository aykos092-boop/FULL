import { useState, useEffect, useRef } from "react";
import { format } from "date-fns";
import { ru } from "date-fns/locale";
import {
  Send, Loader2, Bot, ImageIcon, X, User, CheckCircle,
  Paperclip, FileVideo, File as FileIcon, ChevronDown, ChevronUp,
  MessageSquarePlus, Circle,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

interface SupportChat {
  id: string;
  user_id: string;
  status: string;
  subject: string | null;
  created_at: string;
  updated_at: string;
  user_profile?: {
    full_name: string | null;
    email: string | null;
    phone: string | null;
  };
  last_message?: string;
  unread?: number;
}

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

const AUTO_RESPONSES = [
  "Здравствуйте! Чем могу помочь?",
  "Добро пожаловать в службу поддержки Asloguz!",
  "Ваше обращение принято. Мы разберёмся в ближайшее время.",
  "Пожалуйста, уточните детали проблемы.",
  "Проблема передана техническому отделу.",
  "Спасибо за обращение! Если остались вопросы — готовы помочь.",
  "Вопрос решён. Хорошего дня!",
];

const STORAGE_KEY = (id: string) => `support_admin_read_${id}`;

export const SupportChatAdmin = () => {
  const { user } = useAuth();
  const [chats, setChats] = useState<SupportChat[]>([]);
  const [selectedChatId, setSelectedChatId] = useState<string | null>(null);
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [newMessage, setNewMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [showAutoReply, setShowAutoReply] = useState(false);
  const [statusFilter, setStatusFilter] = useState<"all" | "open" | "resolved">("all");
  const [dbMissing, setDbMissing] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const fetchChats = async () => {
    const { data, error } = await supabase
      .from("support_chats")
      .select("*")
      .order("updated_at", { ascending: false });

    if (error) {
      const status = (error as any)?.status ?? 0;
      if (status === 404 || status === 400) {
        setDbMissing(true);
        setLoading(false);
      }
      return;
    }
    if (!data) return;

    const userIds = [...new Set(data.map((c) => c.user_id))];
    const { data: profiles } = await supabase
      .from("profiles")
      .select("user_id, full_name, email, phone")
      .in("user_id", userIds);

    const profileMap = new Map(profiles?.map((p) => [p.user_id, p]) || []);

    const enriched: SupportChat[] = await Promise.all(
      data.map(async (chat) => {
        const { data: lastMsg } = await supabase
          .from("support_messages")
          .select("content, created_at, sender_id")
          .eq("chat_id", chat.id)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();

        // Count unread messages from user (not admin, not system)
        const lastRead = localStorage.getItem(STORAGE_KEY(chat.id)) || "1970-01-01";
        const { count } = await supabase
          .from("support_messages")
          .select("*", { count: "exact", head: true })
          .eq("chat_id", chat.id)
          .eq("is_system", false)
          .neq("sender_id", user?.id || "")
          .gt("created_at", lastRead);

        return {
          ...chat,
          user_profile: profileMap.get(chat.user_id),
          last_message: lastMsg?.content || "",
          unread: count || 0,
        };
      })
    );

    setChats(enriched);
    setLoading(false);
  };

  useEffect(() => {
    fetchChats();
  }, []);

  // Subscribe to new chats
  useEffect(() => {
    const channel = supabase
      .channel("admin-support-chats")
      .on("postgres_changes", { event: "*", schema: "public", table: "support_chats" }, () =>
        fetchChats()
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  const fetchMessages = async (chatId: string) => {
    const { data } = await supabase
      .from("support_messages")
      .select("*")
      .eq("chat_id", chatId)
      .order("created_at", { ascending: true });
    setMessages(data || []);
    // Mark as read
    localStorage.setItem(STORAGE_KEY(chatId), new Date().toISOString());
    setChats((prev) => prev.map((c) => (c.id === chatId ? { ...c, unread: 0 } : c)));
  };

  useEffect(() => {
    if (!selectedChatId) return;
    fetchMessages(selectedChatId);
  }, [selectedChatId]);

  // Subscribe to new messages in selected chat
  useEffect(() => {
    if (!selectedChatId) return;
    const channel = supabase
      .channel(`admin-support-messages-${selectedChatId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "support_messages",
          filter: `chat_id=eq.${selectedChatId}`,
        },
        (payload) => {
          const msg = payload.new as SupportMessage;
          setMessages((prev) => {
            if (prev.find((m) => m.id === msg.id)) return prev;
            return [...prev, msg];
          });
          // Mark as read since chat is open
          localStorage.setItem(STORAGE_KEY(selectedChatId), new Date().toISOString());
        }
      )
      .subscribe();

    // Also update unread for other chats
    const allChatsChannel = supabase
      .channel("admin-all-support-msgs")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "support_messages" },
        (payload) => {
          const msg = payload.new as SupportMessage;
          if (msg.chat_id !== selectedChatId && !msg.is_system && msg.sender_id !== user?.id) {
            setChats((prev) =>
              prev.map((c) => (c.id === msg.chat_id ? { ...c, unread: (c.unread || 0) + 1, last_message: msg.content } : c))
            );
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
      supabase.removeChannel(allChatsChannel);
    };
  }, [selectedChatId, user?.id]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const uploadFile = async (file: File): Promise<string | null> => {
    if (!selectedChatId) return null;
    const safeName = file.name.replace(/[^a-zA-Z0-9._\-\u0400-\u04FF]/g, "_");
    const path = `support/${selectedChatId}/${Date.now()}-${safeName}`;
    const { error } = await supabase.storage
      .from("chat-files")
      .upload(path, file, { upsert: true });
    if (error) return null;
    const { data } = supabase.storage.from("chat-files").getPublicUrl(path);
    return data.publicUrl;
  };

  const handleSend = async (e: React.FormEvent, overrideText?: string) => {
    e.preventDefault();
    const text = overrideText ?? newMessage;
    if (!user || !selectedChatId || (!text.trim() && !selectedFile)) return;

    setSending(true);
    let fileUrl: string | null = null;
    let content = text.trim();

    if (selectedFile && !overrideText) {
      setUploading(true);
      fileUrl = await uploadFile(selectedFile);
      setUploading(false);
      if (!content) {
        const ft = getFileType(selectedFile.name);
        content =
          ft === "image" ? "📷 Фото" : ft === "video" ? "📹 Видео" : `📎 ${selectedFile.name}`;
      }
    }

    await supabase.from("support_messages").insert({
      chat_id: selectedChatId,
      sender_id: user.id,
      content,
      file_url: fileUrl,
      is_system: false,
    });

    await supabase
      .from("support_chats")
      .update({ updated_at: new Date().toISOString() })
      .eq("id", selectedChatId);

    setSending(false);
    if (!overrideText) {
      setNewMessage("");
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
    setShowAutoReply(false);
  };

  const resolveChat = async (chatId: string) => {
    await supabase.from("support_chats").update({ status: "resolved" }).eq("id", chatId);
    fetchChats();
  };

  const renderMedia = (url: string) => {
    const type = getFileType(url);
    if (type === "image") {
      return (
        <a href={url} target="_blank" rel="noopener noreferrer">
          <img
            src={url}
            alt="Изображение"
            className="mt-1.5 max-w-[220px] rounded-xl cursor-pointer hover:opacity-90 transition-opacity"
          />
        </a>
      );
    }
    if (type === "video") {
      return (
        <video src={url} controls className="mt-1.5 max-w-[220px] rounded-xl" preload="metadata" />
      );
    }
    return (
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-1.5 flex items-center gap-1.5 text-xs underline opacity-80 hover:opacity-100"
      >
        <FileIcon className="w-3.5 h-3.5 shrink-0" />
        {getFileName(url)}
      </a>
    );
  };

  const selectedChat = chats.find((c) => c.id === selectedChatId);

  const filteredChats = chats.filter((c) => {
    if (statusFilter === "open") return c.status !== "resolved";
    if (statusFilter === "resolved") return c.status === "resolved";
    return true;
  });

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (dbMissing) {
    return (
      <div className="flex flex-col items-center justify-center h-64 gap-4 text-center px-6">
        <div className="w-14 h-14 rounded-2xl bg-amber-100 dark:bg-amber-900/30 flex items-center justify-center">
          <MessageSquarePlus className="w-7 h-7 text-amber-600" />
        </div>
        <div>
          <p className="font-semibold text-base">Таблицы чата ещё не созданы</p>
          <p className="text-sm text-muted-foreground mt-1">
            Запустите SQL-миграцию в Supabase Dashboard (SQL Editor):
          </p>
          <code className="text-xs bg-muted rounded px-3 py-1.5 mt-2 inline-block font-mono text-left break-all">
            supabase/migrations/20260226000001_support_chat_setup.sql
          </code>
        </div>
        <Button variant="outline" size="sm" onClick={() => { setDbMissing(false); setLoading(true); fetchChats(); }}>
          Повторить подключение
        </Button>
      </div>
    );
  }

  const openCount = chats.filter((c) => c.status !== "resolved").length;
  const totalUnread = chats.reduce((sum, c) => sum + (c.unread || 0), 0);

  return (
    <div className="flex h-[680px] border rounded-xl overflow-hidden bg-card">
      {/* Left panel: chat list */}
      <div className="w-72 shrink-0 border-r flex flex-col">
        {/* Header */}
        <div className="p-3 border-b bg-muted/30 space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-sm">
              Обращения
              {totalUnread > 0 && (
                <Badge className="ml-2 h-4 text-[10px] px-1.5 bg-red-500">{totalUnread}</Badge>
              )}
            </h3>
            <div className="flex items-center gap-1">
              <Circle className="w-2 h-2 fill-emerald-500 text-emerald-500" />
              <span className="text-xs text-muted-foreground">{openCount} открыто</span>
            </div>
          </div>
          {/* Status filter */}
          <div className="flex gap-1">
            {(["all", "open", "resolved"] as const).map((f) => (
              <button
                key={f}
                onClick={() => setStatusFilter(f)}
                className={cn(
                  "flex-1 text-[10px] py-1 rounded-md transition-colors",
                  statusFilter === f
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted hover:bg-muted/80 text-muted-foreground"
                )}
              >
                {f === "all" ? "Все" : f === "open" ? "Открытые" : "Решённые"}
              </button>
            ))}
          </div>
        </div>

        <ScrollArea className="flex-1">
          {filteredChats.length === 0 && (
            <p className="text-center text-sm text-muted-foreground py-8">Нет обращений</p>
          )}
          {filteredChats.map((chat) => (
            <button
              key={chat.id}
              onClick={() => setSelectedChatId(chat.id)}
              className={cn(
                "w-full text-left p-3 border-b hover:bg-accent transition-colors",
                selectedChatId === chat.id && "bg-primary/10"
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="relative shrink-0">
                    <Avatar className="w-7 h-7">
                      <AvatarFallback className="text-xs">
                        {chat.user_profile?.full_name?.charAt(0) ||
                          chat.user_profile?.email?.charAt(0) ||
                          "?"}
                      </AvatarFallback>
                    </Avatar>
                    {(chat.unread || 0) > 0 && (
                      <span className="absolute -top-0.5 -right-0.5 h-3.5 w-3.5 rounded-full bg-red-500 text-white text-[8px] font-bold flex items-center justify-center">
                        {(chat.unread || 0) > 9 ? "9+" : chat.unread}
                      </span>
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className={cn("text-sm truncate", (chat.unread || 0) > 0 && "font-semibold")}>
                      {chat.user_profile?.full_name ||
                        chat.user_profile?.email ||
                        chat.user_id.substring(0, 8)}
                    </p>
                    {chat.last_message && (
                      <p className="text-xs text-muted-foreground truncate">{chat.last_message}</p>
                    )}
                  </div>
                </div>
                <Badge
                  variant={chat.status === "resolved" ? "secondary" : "default"}
                  className="text-[10px] shrink-0"
                >
                  {chat.status === "resolved" ? "Решено" : "Открыт"}
                </Badge>
              </div>
              <p className="text-[10px] text-muted-foreground mt-1 text-right">
                {format(new Date(chat.updated_at), "d MMM HH:mm", { locale: ru })}
              </p>
            </button>
          ))}
        </ScrollArea>
      </div>

      {/* Right panel: messages */}
      <div className="flex-1 flex flex-col min-w-0">
        {!selectedChatId ? (
          <div className="flex-1 flex items-center justify-center text-muted-foreground">
            <div className="text-center">
              <User className="w-10 h-10 mx-auto mb-2 opacity-30" />
              <p className="text-sm">Выберите обращение слева</p>
              {totalUnread > 0 && (
                <p className="text-xs text-red-500 mt-1">{totalUnread} непрочитанных</p>
              )}
            </div>
          </div>
        ) : (
          <>
            {/* Chat header */}
            <div className="p-3 border-b bg-muted/20 flex items-center justify-between shrink-0">
              <div>
                <p className="font-medium text-sm">
                  {selectedChat?.user_profile?.full_name ||
                    selectedChat?.user_profile?.email ||
                    "Пользователь"}
                </p>
                <div className="flex items-center gap-3 mt-0.5">
                  {selectedChat?.user_profile?.phone && (
                    <a
                      href={`tel:${selectedChat.user_profile.phone}`}
                      className="text-xs text-primary hover:underline"
                    >
                      {selectedChat.user_profile.phone}
                    </a>
                  )}
                  {selectedChat?.user_profile?.email && (
                    <span className="text-xs text-muted-foreground">
                      {selectedChat.user_profile.email}
                    </span>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2">
                {selectedChat?.status !== "resolved" && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => resolveChat(selectedChatId)}
                    className="text-xs gap-1"
                  >
                    <CheckCircle className="w-3 h-3" />
                    Решено
                  </Button>
                )}
              </div>
            </div>

            {/* Messages */}
            <ScrollArea className="flex-1 p-4">
              <div className="space-y-3">
                {messages.map((msg) => {
                  const isAdmin = msg.sender_id === user?.id;
                  const isSystem = msg.is_system;

                  if (isSystem) {
                    return (
                      <div key={msg.id} className="flex justify-center">
                        <div className="flex items-center gap-1.5 px-4 py-2 rounded-full bg-muted text-muted-foreground text-xs">
                          <Bot className="w-3.5 h-3.5" />
                          {msg.content}
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div key={msg.id} className={cn("flex gap-3", isAdmin && "flex-row-reverse")}>
                      <Avatar className="w-7 h-7 shrink-0">
                        <AvatarFallback
                          className={cn(
                            "text-xs",
                            isAdmin ? "bg-primary/20 text-primary" : "bg-muted"
                          )}
                        >
                          {isAdmin ? "A" : selectedChat?.user_profile?.full_name?.charAt(0) || "?"}
                        </AvatarFallback>
                      </Avatar>
                      <div
                        className={cn(
                          "max-w-[65%] flex flex-col",
                          isAdmin ? "items-end" : "items-start"
                        )}
                      >
                        <div
                          className={cn(
                            "rounded-2xl px-3 py-2 text-sm",
                            isAdmin
                              ? "bg-primary text-primary-foreground rounded-tr-sm"
                              : "bg-muted rounded-tl-sm"
                          )}
                        >
                          {!isAdmin && (
                            <p className="text-[10px] font-semibold mb-0.5 opacity-60 uppercase tracking-wide">
                              {selectedChat?.user_profile?.full_name || "Пользователь"}
                            </p>
                          )}
                          {msg.content &&
                            !["📷 Фото", "📹 Видео"].includes(msg.content) &&
                            !msg.content.startsWith("📎") && (
                              <p className="whitespace-pre-wrap break-words">{msg.content}</p>
                            )}
                          {msg.file_url && renderMedia(msg.file_url)}
                        </div>
                        <p
                          className={cn(
                            "text-[10px] text-muted-foreground mt-0.5",
                            isAdmin && "text-right"
                          )}
                        >
                          {format(new Date(msg.created_at), "HH:mm", { locale: ru })}
                        </p>
                      </div>
                    </div>
                  );
                })}
                <div ref={bottomRef} />
              </div>
            </ScrollArea>

            {/* Auto-reply templates */}
            {showAutoReply && (
              <div className="border-t bg-muted/20 px-3 py-2 shrink-0">
                <p className="text-xs text-muted-foreground mb-2 font-medium">
                  Быстрые ответы
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {AUTO_RESPONSES.map((text) => (
                    <button
                      key={text}
                      onClick={(e) => {
                        setNewMessage(text);
                        setShowAutoReply(false);
                      }}
                      className="text-xs px-2.5 py-1.5 rounded-full border bg-background hover:bg-primary hover:text-primary-foreground hover:border-primary transition-colors text-left"
                    >
                      {text}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* File preview */}
            {selectedFile && (
              <div className="px-3 py-2 border-t bg-muted/20 flex items-center gap-2 shrink-0">
                {selectedFile.type.startsWith("image/") ? (
                  <ImageIcon className="w-4 h-4 text-muted-foreground shrink-0" />
                ) : selectedFile.type.startsWith("video/") ? (
                  <FileVideo className="w-4 h-4 text-blue-500 shrink-0" />
                ) : (
                  <FileIcon className="w-4 h-4 text-muted-foreground shrink-0" />
                )}
                <span className="text-sm truncate flex-1">{selectedFile.name}</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-6 w-6"
                  onClick={() => setSelectedFile(null)}
                >
                  <X className="w-3 h-3" />
                </Button>
              </div>
            )}

            {/* Reply input */}
            <form
              onSubmit={handleSend}
              className="p-3 border-t flex gap-2 items-center shrink-0"
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*,video/*,.pdf,.doc,.docx,.xls,.xlsx,.zip,.rar,.txt,.csv"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) setSelectedFile(f);
                  e.target.value = "";
                }}
              />
              {/* Attach */}
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => fileInputRef.current?.click()}
                disabled={sending || uploading}
                className="h-8 w-8 shrink-0"
                title="Прикрепить файл"
              >
                <Paperclip className="w-4 h-4" />
              </Button>
              {/* Auto-reply toggle */}
              <Button
                type="button"
                variant={showAutoReply ? "default" : "ghost"}
                size="icon"
                onClick={() => setShowAutoReply((v) => !v)}
                className="h-8 w-8 shrink-0"
                title="Быстрые ответы"
              >
                <MessageSquarePlus className="w-4 h-4" />
              </Button>
              <Input
                value={newMessage}
                onChange={(e) => setNewMessage(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    handleSend(e as unknown as React.FormEvent);
                  }
                }}
                placeholder="Ответить пользователю..."
                disabled={sending || uploading}
                className="flex-1 h-8 text-sm"
              />
              <Button
                type="submit"
                size="icon"
                className="h-8 w-8 shrink-0"
                disabled={(!newMessage.trim() && !selectedFile) || sending || uploading}
              >
                {sending || uploading ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <Send className="w-3 h-3" />
                )}
              </Button>
            </form>
          </>
        )}
      </div>
    </div>
  );
};
