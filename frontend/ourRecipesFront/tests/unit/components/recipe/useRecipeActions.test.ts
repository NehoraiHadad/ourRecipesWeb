import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useRecipeActions } from '@/components/recipe/useRecipeActions';
import type { SerializedRecipe } from '@/lib/serializers/recipeTypes';
import { apiService } from '@/services/apiService';
import { RecipeService } from '@/services/recipeService';

vi.mock('@/services/apiService', () => ({ apiService: { post: vi.fn() } }));
vi.mock('@/services/recipeService', () => ({ RecipeService: { saveRecipe: vi.fn() } }));
const post = vi.mocked(apiService.post);
const original = { telegram_id: 1, raw_content: 'עוגה' } as SerializedRecipe;

describe('AI reformat preview', () => {
  it('does not attach a late response to another recipe', async () => {
    let finish!: (value: unknown) => void;
    post.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
    const { result, rerender } = renderHook(useRecipeActions, { initialProps: original });
    let request!: Promise<void>;
    act(() => { request = result.current.requestReformat(); });
    expect(result.current.isLoading).toBe(true);
    rerender({ ...original, telegram_id: 2, raw_content: 'מרק' });
    await act(async () => { finish({ data: { message: 'עוגה חדשה' } }); await request; });
    expect(result.current.aiPreview).toBeNull();
    expect(result.current.recipe.telegram_id).toBe(2);
    expect(await result.current.saveAiPreview()).toBe(false);
    expect(RecipeService.saveRecipe).not.toHaveBeenCalled();
  });

  it('keeps the original after failure and waits for explicit approval after retry', async () => {
    post.mockRejectedValueOnce({ status: 429, message: 'provider details' })
      .mockResolvedValueOnce({ data: { message: 'עוגה חדשה' } });
    const { result } = renderHook(() => useRecipeActions(original));
    await act(() => result.current.requestReformat());
    expect(result.current.aiError).toContain('מגבלת הבקשות');
    expect(result.current.recipe).toEqual(original);
    await act(() => result.current.requestReformat());
    expect(result.current.aiError).toBe('');
    expect(result.current.aiPreview).toBe('עוגה חדשה');
    expect(RecipeService.saveRecipe).not.toHaveBeenCalled();
    expect(post).toHaveBeenCalledWith('/api/recipes/reformat', { text: 'עוגה' }, { timeout: 75000 });
  });
});
