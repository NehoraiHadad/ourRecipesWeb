import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  activateOfflineAccount, offlineStatus, removeOfflineRecipe, saveOfflineRecipe, OFFLINE_PAGE
} from '@/services/offlineRecipes';
import type { SerializedRecipe } from '@/lib/serializers/recipeTypes';

const recipe = {
  telegram_id: -2,
  title: 'מרק ירקות',
  ingredients: [{ quantity: '1/2', unit: 'כוס', name: 'עדשים' }],
  instructions: 'מבשלים ומגישים',
  raw_content: 'המתכון המקורי',
  updated_at: '2026-01-01',
  shareProof: 'private-link',
  image_url: 'private-image',
  versions: [{ change_description: 'private-version' }]
} as unknown as SerializedRecipe;

const cache = { match: vi.fn(), add: vi.fn() };
describe('private offline reader', () => {
  beforeEach(() => {
    localStorage.clear();
    activateOfflineAccount('user:1');
    vi.stubGlobal('navigator', { serviceWorker: { register: vi.fn().mockResolvedValue({ active: true }) } });
    vi.stubGlobal('caches', { open: vi.fn().mockResolvedValue(cache) });
    cache.match.mockReset();
    cache.add.mockReset();
  });

  afterEach(() => {
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  it('saves only explicit copies, preserves negative IDs and never caches an API response', async () => {
    expect(offlineStatus('user:1', recipe)).toBe('missing');
    await saveOfflineRecipe('user:1', recipe);
    expect(cache.add).toHaveBeenCalledExactlyOnceWith(OFFLINE_PAGE);
    expect(offlineStatus('user:1', recipe)).toBe('saved');
    const text = JSON.stringify(localStorage);
    expect(text).toContain('1/2 כוס עדשים');
    expect(text).toContain('המתכון המקורי');
    expect(text).toContain('מבשלים ומגישים');
    expect(text).not.toContain('private-');
    expect(offlineStatus('user:1', { ...recipe, updated_at: '2026-02-02' })).toBe('stale');
    removeOfflineRecipe('user:1', -2);
    expect(offlineStatus('user:1', recipe)).toBe('missing');
  });

  it.each(['user:2', null])('removes copies on account change to %s and preserves unrelated state', async account => {
    localStorage.setItem('shopping:queue', 'preserve');
    await saveOfflineRecipe('user:1', recipe);
    activateOfflineAccount('user:1');
    expect(offlineStatus('user:1', recipe)).toBe('saved');
    activateOfflineAccount(account);
    expect(offlineStatus('user:1', recipe)).toBe('unavailable');
    expect(localStorage.getItem('shopping:queue')).toBe('preserve');
    expect(JSON.stringify(localStorage)).not.toContain('מרק ירקות');
  });

  it('refuses an in-flight save after an account switch', async () => {
    cache.add.mockImplementationOnce(() => activateOfflineAccount('user:2'));
    await expect(saveOfflineRecipe('user:1', recipe)).rejects.toThrow('Account changed');
    expect(offlineStatus('user:2', recipe)).toBe('missing');
    expect(JSON.stringify(localStorage)).not.toContain('מרק ירקות');
  });

  it('reports cache failure and refuses to save a transient generated preview', async () => {
    cache.add.mockRejectedValueOnce(new Error('cache quota'));
    await expect(saveOfflineRecipe('user:1', recipe)).rejects.toThrow('cache quota');
    await expect(saveOfflineRecipe('user:1', { ...recipe, telegram_id: 0 })).rejects.toThrow('No recipe ID');
    expect(offlineStatus('user:1', recipe)).toBe('missing');
  });
});
