import { formatIngredient } from '@/lib/recipes/ingredientParser';
import type { SerializedRecipe } from '@/lib/serializers/recipeTypes';

// Contract shared with public/offline-recipes.html. Store only reader text,
// never API responses, credentials, signed URLs or recipe-sharing proofs.
const ACTIVE = 'recipes:offline:account';
const PREFIX = 'recipes:offline:v1:';
export const OFFLINE_PAGE = '/offline-recipes.html';
export const OFFLINE_CHANGE = 'recipes:offline-change';

const storageKey = (account: string, id: number) => PREFIX + encodeURIComponent(account) + ':' + id;

export function activateOfflineAccount(account: string | null) {
  try {
    if (account && localStorage.getItem(ACTIVE) === account) return;
    // Invalidate the previous session before touching any of its copies.
    localStorage.removeItem(ACTIVE);
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith(PREFIX)) localStorage.removeItem(key);
    }
    if (account) localStorage.setItem(ACTIVE, account);
    window.dispatchEvent(new Event(OFFLINE_CHANGE));
  } catch { /* Blocked storage must not prevent login or logout. */ }
}

export function offlineSnapshot(recipe: SerializedRecipe) {
  return {
    id: recipe.telegram_id,
    title: recipe.title?.trim() || 'מתכון ללא שם',
    ingredients: recipe.ingredients.map(formatIngredient),
    instructions: recipe.instructions?.trim() || '',
    original: recipe.raw_content?.trim() || '',
    servings: recipe.servings,
    preparation: recipe.preparation_time,
    cooking: recipe.cooking_time,
    revision: recipe.updated_at || recipe.created_at
  };
}

export function offlineStatus(account: string, recipe: SerializedRecipe) {
  try {
    if (localStorage.getItem(ACTIVE) !== account) return 'unavailable';
    const raw = localStorage.getItem(storageKey(account, recipe.telegram_id));
    if (!raw) return 'missing';
    const item = JSON.parse(raw);
    if (item.id !== recipe.telegram_id || !Array.isArray(item.ingredients)) return 'missing';
    return item.revision === (recipe.updated_at || recipe.created_at) ? 'saved' : 'stale';
  } catch { return 'unavailable'; }
}

export async function saveOfflineRecipe(account: string, recipe: SerializedRecipe) {
  if (!Number.isSafeInteger(recipe.telegram_id) || recipe.telegram_id === 0) throw new Error('No recipe ID');
  if (!navigator.serviceWorker || !window.caches) throw new Error('Offline reader unsupported');
  // A cache eviction can remove the shell separately from local storage.
  const registration = await navigator.serviceWorker.register('/sw.js');
  if (!registration.active) await navigator.serviceWorker.ready;
  const cache = await caches.open('recipe-reader-v1');
  if (!await cache.match(OFFLINE_PAGE)) await cache.add(OFFLINE_PAGE);
  // The user may have switched accounts while the reader was being installed.
  if (!account || localStorage.getItem(ACTIVE) !== account) throw new Error('Account changed');
  const key = storageKey(account, recipe.telegram_id);
  localStorage.setItem(key, JSON.stringify({ ...offlineSnapshot(recipe), savedAt: Date.now() }));
  window.dispatchEvent(new Event(OFFLINE_CHANGE));
}

export function removeOfflineRecipe(account: string, id: number) {
  if (localStorage.getItem(ACTIVE) !== account) throw new Error('Account changed');
  localStorage.removeItem(storageKey(account, id));
  window.dispatchEvent(new Event(OFFLINE_CHANGE));
}
