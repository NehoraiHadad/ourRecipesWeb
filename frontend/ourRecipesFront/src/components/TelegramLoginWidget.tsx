import { useEffect, useState } from "react";

type TelegramCallback = (user: Record<string, unknown>) => void;

export default function TelegramLoginWidget({ onLogin, disabled }: { onLogin: TelegramCallback; disabled: boolean }) {
  const [widget, setWidget] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const target = window as Window & { handleTelegramAuth?: TelegramCallback };
    target.handleTelegramAuth = onLogin;
    return () => { delete target.handleTelegramAuth; };
  }, [onLogin]);

  useEffect(() => {
    if (!process.env.NEXT_PUBLIC_TELEGRAM_BOT) return;
    const script = document.createElement("script");
    script.src = "https://telegram.org/js/telegram-widget.js?7";
    script.setAttribute(
      "data-telegram-login",
      process.env.NEXT_PUBLIC_TELEGRAM_BOT
    );
    script.setAttribute("data-size", "large");
    script.setAttribute("data-radius", "10");
    script.setAttribute("data-userpic", "false");
    script.setAttribute("data-request-access", "write");
    script.setAttribute("data-onauth", "handleTelegramAuth(user)");
    script.async = true;

    const container = document.getElementById('telegram-widget-container');
    setWidget('loading');
    const timeout = setTimeout(() => setWidget('failed'), 10000);
    const observer = new MutationObserver(() => {
      const frame = container?.querySelector('iframe');
      if (frame) frame.onload = () => {
        clearTimeout(timeout);
        setWidget('ready');
      };
    });
    if (container) observer.observe(container, { childList: true });
    script.onerror = () => { clearTimeout(timeout); setWidget('failed'); };
    container?.appendChild(script);
    return () => {
      clearTimeout(timeout);
      observer.disconnect();
      script.onerror = null;
      const frame = container?.querySelector('iframe');
      if (frame) frame.onload = null;
      container?.replaceChildren();
    };
  }, [attempt]);

  if (!process.env.NEXT_PUBLIC_TELEGRAM_BOT) {
    return <p role="status" className="text-center text-secondary-700 text-sm">כניסה דרך טלגרם אינה זמינה כרגע</p>;
  }

  return (
    <div className="flex flex-col items-center justify-center rounded-xl bg-primary-50 p-3">
      <div id="telegram-widget-container" hidden={disabled || widget === 'failed'} className="max-w-full overflow-auto" />
      {widget === 'loading' && <p role="status">טוענים את טלגרם…</p>}
      {widget === 'failed' && <div role="alert" className="text-center text-secondary-800">
        <p>לא הצלחנו לטעון את טלגרם</p>
        <button className="underline text-primary-900 min-h-11" disabled={disabled}
          onClick={() => retry(n => n + 1)}>לנסות שוב</button>
      </div>}
    </div>
  );
}
