import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import MealSuggestionForm from '@/components/MealSuggestionForm';
import { apiService } from '@/services/apiService';
import { RecipeService } from '@/services/recipeService';

vi.mock('@/context/AuthContext', () => ({ useAuthContext: () => ({ authState: { canEdit: true } }) }));
vi.mock('@/context/NotificationContext', () => ({ useNotification: () => ({ addNotification: vi.fn() }) }));
vi.mock('@/components/ui/FeatureIndicator', () => ({ FeatureIndicator: ({ children }: { children: ReactNode }) => children }));
vi.mock('@/components/RecipeDisplay', () => ({ default: () => null }));
vi.mock('@/components/recipe/RawRecipeView', () => ({
  default: ({ text, image }: {text: string; image: string}) => <p>{text} {image}</p>
}));
vi.mock('@/services/apiService', () => ({ apiService: { post: vi.fn() } }));
vi.mock('@/services/recipeService', () => ({ RecipeService: { addRecipe: vi.fn() } }));

const post = vi.mocked(apiService.post);
const suggestion = (message: string) => ({ data: { message, recipe: { raw_content: message, ingredients: [] } } });
const generated = { data: { image_url: 'https://example.org/new.png' } };

function suggest() {
  render(<MealSuggestionForm />);
  fireEvent.click(screen.getByLabelText('הוסף תמונה להצעה'));
  fireEvent.click(screen.getByText('קבל הצעת מתכון'));
}

describe('Suggested recipe image', () => {
  beforeEach(() => { post.mockReset(); vi.mocked(RecipeService.addRecipe).mockReset(); });

  it('cannot attach an earlier photo to a refined recipe', async () => {
    let finish!: (value: unknown) => void;
    const first = new Promise(resolve => { finish = resolve; });
    post.mockResolvedValueOnce(suggestion('first')).mockReturnValueOnce(first)
      .mockResolvedValueOnce(suggestion('second')).mockResolvedValueOnce(generated);
    suggest();
    await screen.findByText('first');
    expect(screen.getByText('שמור מתכון')).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/רוצה לשפר/), { target: { value: 'בלי מלח' } });
    fireEvent.click(screen.getByText(/שפר מתכון/));
    await screen.findByText(/new.png/);
    await act(async () => { finish({ data: { image_url: 'https://example.org/old.png' } }); await first; });
    expect(screen.queryByText(/old.png/)).toBeNull();
    fireEvent.click(screen.getByText('שמור מתכון'));
    await screen.findByText(/נשמר בהצלחה/);
    expect(RecipeService.addRecipe).toHaveBeenCalledWith({ newText: 'second', image: generated.data.image_url });
  });

  it('can retry just the photo after a provider failure without losing the suggestion', async () => {
    post.mockResolvedValueOnce(suggestion('first')).mockRejectedValueOnce(new Error()).mockResolvedValueOnce(generated);
    suggest();
    const retry = await screen.findByText('ניסיון נוסף לתמונה');
    expect(screen.getByText('first')).toBeVisible();
    expect(screen.getByText('שמור מתכון')).toBeEnabled();
    fireEvent.click(retry);
    await screen.findByText(/new.png/);
    expect(post.mock.calls.map(call => call[0])).toEqual(['/api/recipes/suggest', '/api/recipes/generate-image', '/api/recipes/generate-image']);
  });
});
