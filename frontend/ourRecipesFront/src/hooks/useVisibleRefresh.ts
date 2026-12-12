import { useEffect, useRef } from 'react';

// Keep a single request in flight and stop polling hidden or disconnected tabs.
export function useVisibleRefresh(enabled: boolean, refresh: () => Promise<void>) {
  const latest = useRef(refresh);
  useEffect(() => { latest.current = refresh; }, [refresh]);
  useEffect(() => {
    if (!enabled) return;
    let busy = false;
    const run = async () => {
      if (busy || document.hidden || !navigator.onLine) return;
      busy = true;
      try { await latest.current(); } finally { busy = false; }
    };
    const timer = window.setInterval(run, 5000);
    document.addEventListener('visibilitychange', run);
    window.addEventListener('online', run);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', run);
      window.removeEventListener('online', run);
    };
  }, [enabled]);
}
