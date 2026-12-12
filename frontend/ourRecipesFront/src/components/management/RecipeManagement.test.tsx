import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import RecipeManagement from '../RecipeManagement';

const { get, fetchRecipe } = vi.hoisted(() => ({ get: vi.fn(), fetchRecipe: vi.fn() }));
vi.mock('@/services/apiService', () => ({ apiService: { get } }));
vi.mock('@/services/recipeService', () => ({ RecipeService: { fetchRecipe } }));
vi.mock('@/context/AuthContext', () => ({ useAuthContext: () => ({ authState: { canEdit: true } }) }));
vi.mock('../Modal', () => ({ default: () => null }));
vi.mock('../RecipeModal', () => ({ default: () => null }));
vi.mock('../recipe/RecipeEditForm', () => ({ RecipeEditForm: () => null }));

const page = { data: [{ id: 7, telegram_id: -1, title: 'מרק עדשים', ingredients: [], raw_content: 'מרק',
  created_at: '2026-04-20', is_parsed: false, categories: ['מרקים'] }], pagination: { totalPages: 1 } };

afterEach(() => { vi.resetAllMocks(); });

describe('Recipe management', () => {
  it('recovers from an initial error, clears hidden selections and resets empty search', async () => {
    get.mockRejectedValueOnce(new Error('network')).mockResolvedValueOnce(page);
    render(<RecipeManagement />);
    fireEvent.click(await screen.findByText('ניסיון נוסף'));
    const selected = await screen.findByRole('checkbox', { name: 'בחירת מרק עדשים' });
    fireEvent.click(selected);
    expect(screen.getByText('ניקוי בחירה')).toBeTruthy();
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'עוגה' } });
    expect(screen.queryByText('ניקוי בחירה')).toBeNull();
    fireEvent.click(screen.getByText('הצגת כל המתכונים'));
    expect((screen.getByRole('checkbox') as HTMLInputElement).checked).toBe(false);
  });

  it('offers the same accessible controls in the grid and reports a failed refresh', async () => {
    get.mockResolvedValueOnce(page);
    fetchRecipe.mockRejectedValueOnce(new Error('network'));
    render(<RecipeManagement />);
    fireEvent.click(await screen.findByTitle('תצוגת כרטיסים'));
    fireEvent.click(await screen.findByRole('checkbox', { name: 'בחירת מרק עדשים' }));
    expect(fetchRecipe).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'עריכת מרק עדשים' }));
    expect((await screen.findByRole('alert')).textContent).toContain('טעינת המתכון נכשלה');
    expect(fetchRecipe).toHaveBeenCalledWith(-1);
  });
});
