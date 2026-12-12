import { menuService } from './menuService';
import type { ShoppingList } from '@/types';

// Persist only explicit checkbox assignments. Never replay a delete, login or menu save.
export const SYNC_EVENT = 'recipes:shopping-sync';
const prefix = 'shopping:v1:';
const activeAccount = 'shopping:account';
const snapshot = 'shopping:snapshot';

type Intent = { atHome?: boolean; checked: boolean; revision: string; attempts: number; blocked?: boolean };
const scope = (owner: string) => prefix + encodeURIComponent(owner) + ':';
const listKey = (owner: string, menu: number) => scope(owner) + menu + ':';
const inform = () => window.dispatchEvent(new Event(SYNC_EVENT));

export function activateShopping(owner: string | null) {
  try {
    if (owner) localStorage.setItem(activeAccount, owner);
    else localStorage.removeItem(activeAccount);
    const saved = JSON.parse(sessionStorage.getItem(snapshot) ?? 'null');
    if (saved?.owner !== owner) sessionStorage.removeItem(snapshot);
  } catch { /* No persistent storage available. */ }
}

export function cacheShopping(owner: string, menu: number, name: string, list: ShoppingList) {
  try {
    sessionStorage.setItem(snapshot, JSON.stringify({ owner, menu, name, list }));
  } catch { /* The live list still works with storage disabled. */ }
}

export function cachedShopping(owner: string, menu: number) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(snapshot) ?? 'null');
    if (owner === localStorage.getItem(activeAccount) && saved?.menu === menu && saved.owner === owner) {
      return saved as { list: ShoppingList; name: string };
    }
  } catch { /* Ignore corrupt snapshots. */ }
}

function entries(owner: string, menu?: number) {
  const start = menu ? listKey(owner, menu) : scope(owner);
  const items: Array<[string, Intent]> = [];
  try {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(start) || !/^\d+:\d+$/.test(key.slice(scope(owner).length))) continue;
      try {
        const value = JSON.parse(localStorage.getItem(key) ?? 'null');
        if (typeof value?.checked === 'boolean' && typeof value.revision === 'string') items.push([key, value]);
      } catch { /* Ignore individual corrupt records. */ }
    }
  } catch { /* Private browser mode. */ }
  return items;
}

export function pendingItems(owner: string, menu: number) {
  return new Map(entries(owner, menu).map(([key, value]) => [Number(key.split(':').at(-1)), value]));
}

export function queueCheck(owner: string, menu: number, id: number, checked: boolean, atHome = false) {
  const intent: Intent = { checked, atHome,  revision: crypto.randomUUID(), attempts: 0 };
  localStorage.setItem(listKey(owner, menu) + id, JSON.stringify(intent));
  inform();
  void flushShopping(owner);
}

export function discardBlocked(owner: string, menu: number) {
  for (const [key, value] of entries(owner, menu)) {
    if (value.blocked || value.attempts >= 3) localStorage.removeItem(key);
  }
  inform();
}

const running = new Map<string, Promise<void>>();

export function flushShopping(owner: string, retryMenu?: number): Promise<void> {
  const current = running.get(owner);
  if (current) return current;
  if (!navigator.onLine) return Promise.resolve();
  const run = async () => {
    const tried = new Set<string>();
    while (navigator.onLine) {
      const next = entries(owner).find(([key, intent]) =>
        !intent.blocked && !tried.has(intent.revision) &&
        (intent.attempts < 3 || (retryMenu && key.startsWith(listKey(owner, retryMenu)))));
      if (!next || localStorage.getItem(activeAccount) !== owner) break;
      const [key, intent] = next;
      tried.add(intent.revision);
      const id = Number(key.split(':').at(-1));
      let failed = false;
      try {
        if (intent.atHome) await menuService.updateShoppingItemStatus(id, intent.checked, true);
        else await menuService.updateShoppingItemStatus(id, intent.checked);
      } catch (error) {
        failed = true;
        intent.attempts++;
        const status = (error as { status?: number })?.status;
        intent.blocked = status === 403 || status === 404;
      }
      // The user may have toggled again while this request was in flight.
      if (JSON.parse(localStorage.getItem(key) ?? 'null')?.revision !== intent.revision) continue;
      if (failed) localStorage.setItem(key, JSON.stringify(intent));
      else localStorage.removeItem(key);
      inform();
    }
  };
  const task = Promise.resolve().then(() => navigator.locks
    ? navigator.locks.request(scope(owner), run) : run()
  ).catch(() => { /* Keep unsent records when storage becomes unavailable. */ })
    .finally(() => running.delete(owner));
  running.set(owner, task);
  return task;
}
