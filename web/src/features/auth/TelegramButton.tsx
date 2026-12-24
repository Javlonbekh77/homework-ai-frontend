import { useEffect, useRef } from "react";
import { TELEGRAM_BOT } from "@/data/cloud/config";

/** Telegram Login Widget: tugmani rasmiy skript chizadi, javob imzosini backend tekshiradi */
export function TelegramButton({ onUser }: { onUser: (u: Record<string, string | number>) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const cb = useRef(onUser);
  cb.current = onUser;
  useEffect(() => {
    const el = box.current;
    if (!el || !TELEGRAM_BOT) return;
    const w = window as Window & { onTelegramAuth?: (u: Record<string, string | number>) => void };
    w.onTelegramAuth = (u) => cb.current(u);
    const s = document.createElement("script");
    s.async = true;
    s.src = "https://telegram.org/js/telegram-widget.js?22";
    s.dataset.telegramLogin = TELEGRAM_BOT;
    s.dataset.size = "large";
    s.dataset.radius = "14";
    s.dataset.onauth = "onTelegramAuth(user)";
    s.dataset.requestAccess = "write";
    el.appendChild(s);
    return () => {
      el.innerHTML = "";
      delete w.onTelegramAuth;
    };
  }, []);
  return <div ref={box} className="flex min-h-11 justify-center" />;
}
