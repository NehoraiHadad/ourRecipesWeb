import { useEffect, useState } from 'react';
import { activateShopping, flushShopping, pendingItems, SYNC_EVENT } from '@/services/shoppingSync';

export function useShoppingSync(owner: string | null, loading: boolean) {
  useEffect(() => {
    if (loading) return;
    activateShopping(owner);
    if (!owner) return;
    const sync = () => { void flushShopping(owner); };
    sync();
    window.addEventListener('online', sync);
    window.addEventListener('focus', sync);
    const interval = window.setInterval(sync, 30000);
    return () => {
      window.removeEventListener('online', sync);
      window.removeEventListener('focus', sync);
      window.clearInterval(interval);
    };
  }, [owner, loading]);
}

export function usePendingItems(owner: string, menu: number) {
  const [pending, setPending] = useState(() => pendingItems(owner, menu));
  useEffect(() => {
    const update = () => setPending(pendingItems(owner, menu));
    update();
    window.addEventListener(SYNC_EVENT, update);
    window.addEventListener('storage', update);
    return () => {
      window.removeEventListener(SYNC_EVENT, update);
      window.removeEventListener('storage', update);
    };
  }, [owner, menu]);
  return pending;
}
