import { useState, useEffect, useRef } from "react";
import { format } from "date-fns";
import { ru } from "date-fns/locale";
import {
  Send, Loader2, Bot, Paperclip, X, Headphones,
  File as FileIcon, FileVideo, FileImage, Circle,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Badge } from "@/components/ui/badge";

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

export const SupportChat = () => {
  const { user } = useAuth();
  const [chatId, setChatId] = useState<string | null>(null);
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [newMessage, setNewMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!user) return;
    const initChat = async () => {
      setLoading(true);

      const { data: existing } = await supabase
        .from("support_chats")
        .select("id")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(1)
        .single();

      let id: string;

      if (existing) {
        id = existing.id;
      } else {
        const { data: created, error } = await supabase
          .from("support_chats")
          .insert({ user_id: user.id, subject: "Обращение в поддержку" })
          .select("id")
          .single();

        if (error || !created) {
          setLoading(false);
          return;
        }
        id = created.id;

        await supabase.from("support_messages").insert({
          chat_id: id,
          sender_id: "system",
          content:
            "Здравствуйте! Добро пожаловать в службу поддержки Asloguz. Опишите вашу проблему, и мы постараемся помочь.",
          is_system: true,
        });
      }

      setChatId(id);
      const { data: msgs } = await supabase
        .from("support_messages")
        .select("*")
        .eq("chat_id", id)
        .order("created_at", { ascending: true });

      setMessages(msgs || []);
      setLoading(false);
    };

    initChat();
  }, [user?.id]);

  useEffect(() => {
    if (!chatId) return;
    const channel = supabase
      .channel(`support-chat-${chatId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "support_messages",
          filter: `chat_id=eq.${chatId}`,
        },
        (payload) => {
          setMessages((prev) => {
            const msg = payload.new as SupportMessage;
            if (prev.find((m) => m.id === msg.id)) return prev;
            return [...prev, msg];
          });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [chatId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const uploadFile = async (file: File): Promise<string | null> => {
    if (!chatId) return null;
    const safeName = file.name.replace(/[^a-zA-Z0-9._\-\u0400-\u04FF]/g, "_");
    const path = `support/${chatId}/${Date.now()}-${safeName}`;
    const { error } = await supabase.storage
      .from("chat-files")
      .upload(path, file, { upsert: true });
    if (error) return null;
    const { data } = supabase.storage.from("chat-files").getPublicUrl(path);
    return data.publicUrl;
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !chatId || (!newMessage.trim() && !selectedFile)) return;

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

    await supabase.from("support_messages").insert({
      chat_id: chatId,
      sender_id: user.id,
      content,
      file_url: fileUrl,
      is_system: false,
    });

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
            className="mt-1.5 max-w-[240px] rounded-xl cursor-pointer hover:opacity-90 transition-opacity"
          />
        </a>
      );
    }
    if (type === "video") {
      return (
        <video src={url} controls className="mt-1.5 max-w-[240px] rounded-xl" preload="metadata" />
      );
    }
    return (
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-1.5 flex items-center gap-1.5 text-sm underline opacity-80 hover:opacity-100"
      >
        <FileIcon className="w-4 h-4 shrink-0" />
        {getFileName(url)}
      </a>
    );
  };

  const online = isOnlineHours();

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="flex flex-col h-[calc(100vh-12rem)] max-w-2xl mx-auto">
      {/* Header */}
      <div className="flex items-center gap-3 p-4 border-b bg-card rounded-t-xl">
        <div className="w-10 h-10 rounded-full bg-emerald-100 dark:bg-emerald-900/30 flex items-center justify-center">
          <Headphones className="w-5 h-5 text-emerald-600" />
        </div>
        <div className="flex-1">
          <h2 className="font-semibold">Служба поддержки</h2>
          <div className="flex items-center gap-1.5">
            <Circle
              className={online ? "w-2 h-2 fill-emerald-500 text-emerald-500" : "w-2 h-2 fill-gray-400 text-gray-400"}
            />
            <p className="text-xs text-muted-foreground">
              {online ? "Онлайн • обычно отвечаем быстро" : "Оффлайн • ответим в рабочие часы (9:00–20:00)"}
            </p>
          </div>
        </div>
        <Badge variant="outline" className={online ? "text-xs border-emerald-500 text-emerald-600" : "text-xs"}>
          {online ? "Онлайн" : "Оффлайн"}
        </Badge>
      </div>

      {/* Messages */}
      <ScrollArea className="flex-1 p-4 bg-card border-x">
        <div className="space-y-4">
          {messages.map((msg) => {
            const isOwn = msg.sender_id === user?.id;
            const isSystem = msg.is_system;

            if (isSystem) {
              return (
                <div key={msg.id} className="flex justify-center">
                  <div className="flex items-center gap-2 px-4 py-2 rounded-full bg-muted text-muted-foreground text-sm">
                    <Bot className="w-4 h-4" />
                    {msg.content}
                  </div>
                </div>
              );
            }

            return (
              <div key={msg.id} className={`flex gap-3 ${isOwn ? "flex-row-reverse" : ""}`}>
                <Avatar className="w-8 h-8 shrink-0">
                  <AvatarFallback
                    className={
                      isOwn
                        ? "bg-primary/20 text-primary"
                        : "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400"
                    }
                  >
                    {isOwn ? user?.email?.charAt(0).toUpperCase() : "П"}
                  </AvatarFallback>
                </Avatar>
                <div className={`max-w-[70%] flex flex-col ${isOwn ? "items-end" : "items-start"}`}>
                  <div
                    className={`rounded-2xl px-4 py-2 ${
                      isOwn
                        ? "bg-primary text-primary-foreground rounded-tr-sm"
                        : "bg-muted rounded-tl-sm"
                    }`}
                  >
                    {!isOwn && (
                      <p className="text-xs font-medium mb-1 opacity-70">Поддержка</p>
                    )}
                    {msg.content &&
                      !["📷 Фото", "📹 Видео"].includes(msg.content) &&
                      !msg.content.startsWith("📎") && (
                        <p className="text-sm whitespace-pre-wrap break-words">{msg.content}</p>
                      )}
                    {msg.file_url && renderMedia(msg.file_url)}
                  </div>
                  <p className={`text-xs text-muted-foreground mt-1 ${isOwn ? "text-right" : ""}`}>
                    {format(new Date(msg.created_at), "HH:mm", { locale: ru })}
                  </p>
                </div>
              </div>
            );
          })}
          <div ref={bottomRef} />
        </div>
      </ScrollArea>

      {/* File preview */}
      {selectedFile && (
        <div className="px-4 py-2 border-x border-t bg-muted/30 flex items-center gap-2">
          {selectedFile.type.startsWith("image/") ? (
            <FileImage className="w-4 h-4 text-emerald-600 shrink-0" />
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
            onClick={() => {
              setSelectedFile(null);
              if (fileInputRef.current) fileInputRef.current.value = "";
            }}
          >
            <X className="w-3 h-3" />
          </Button>
        </div>
      )}

      {/* Input */}
      <form
        onSubmit={handleSend}
        className="p-4 border bg-card rounded-b-xl flex gap-2 items-center"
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
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={() => fileInputRef.current?.click()}
          disabled={sending || uploading}
          title="Прикрепить файл (фото, видео, документ)"
        >
          <Paperclip className="w-4 h-4" />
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
          placeholder="Напишите сообщение поддержке..."
          disabled={sending || uploading}
          className="flex-1"
        />
        <Button
          type="submit"
          disabled={(!newMessage.trim() && !selectedFile) || sending || uploading}
          size="icon"
        >
          {sending || uploading ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Send className="w-4 h-4" />
          )}
        </Button>
      </form>
    </div>
  );
};
