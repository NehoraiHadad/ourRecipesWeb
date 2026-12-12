import React from 'react';
import { afterEach, describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import MenuDisplay from '@/components/MenuDisplay';
import MealCourseCard from '@/components/menu/MealCourseCard';
import RecipePicker from '@/components/menu/RecipePicker';
import ShoppingListDisplay from '@/components/ShoppingListDisplay';
import { activateShopping } from '@/services/shoppingSync';

const mocks = vi.hoisted(() => ({
  addMeal: vi.fn(), update: vi.fn(), notify: vi.fn(), search: vi.fn(), menu: vi.fn()
}));
vi.mock('@/context/AuthContext', () => ({
  useAuthContext: () => ({ authState: { user: { id: 'owner' } } })
}));
vi.mock('@/components/recipe/RecipeDetails', () => ({ default: () => null }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/context/NotificationContext', () => ({ useNotification: () => ({ addNotification: mocks.notify }) }));
vi.mock('@/context/FontContext', () => ({ useFont: () => ({ currentFont: 'sans' }) }));
vi.mock('@/services/searchService', () => ({ SearchService: { search: mocks.search } }));
vi.mock('@/services/menuService', () => ({
  menuService: {
    getMenu: mocks.menu,
    addMealToMenu: mocks.addMeal,
    getShoppingList: async () => ({ shopping_list: { ירקות: [
      { id: 2, ingredient_name: 'בצל', quantity: '1', is_checked: false },
      { id: 3, ingredient_name: 'גזר', quantity: '2', is_checked: true }
    ] } }),
    updateShoppingItemStatus: mocks.update
  }
}));

afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

describe('menu interactions', () => {
  const menu = {
    id: 48, name: 'ארוחת חג', total_servings: 4, user_id: 'owner',
    is_public: false, share_token: 'test', created_at: '2026-05-08'
  };

  it('retries the read only when an add has already succeeded', async () => {
    const user = userEvent.setup();
    mocks.menu.mockRejectedValueOnce(new Error('disconnected')).mockResolvedValueOnce({ menu });
    render(<MenuDisplay menu={menu} />);
    await user.click(screen.getByRole('button', { name: 'הוסף ארוחה' }));
    await user.click(await screen.findByRole('button', { name: 'הוסף' }));
    await user.click(await screen.findByRole('button', { name: 'טעינה חוזרת של התפריט' }));
    await screen.findByRole('button', { name: 'הוסף ארוחה' });
    expect(mocks.addMeal).toHaveBeenCalledTimes(1);
    expect(mocks.menu).toHaveBeenCalledTimes(2);
  });

  it('hides destructive actions when reading a public menu by id', () => {
    render(<MenuDisplay menu={{ ...menu, user_id: 'other', is_public: true }} />);
    expect(screen.queryByRole('button', { name: 'מחק' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'ביטול שיתוף' })).toBeNull();
    expect(screen.getByText('תפריט לצפייה בלבד')).toBeDefined();
  });

  it('uses the recipe lookup id for keyboard navigation and keeps editing actions independent', async () => {
    const user = userEvent.setup();
    const open = vi.fn();
    const replace = vi.fn();
    render(<MealCourseCard course={{ recipe_id: 77, course_order: 1,
      recipe: { id: 77, telegram_id: -12, title: 'מרק עגבניות' } }} onOpenRecipe={open}
      actions={<button onClick={replace}>החלף</button>} />);
    await user.tab();
    await user.keyboard('{Enter}');
    expect(open).toHaveBeenCalledExactlyOnceWith(-12);
    await user.tab();
    await user.keyboard(' ');
    expect(replace).toHaveBeenCalledTimes(1);
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('keeps signed ids after replacement without guessing the number of servings', async () => {
    const user = userEvent.setup();
    const onPick = vi.fn();
    mocks.search.mockResolvedValue({ results: [{ id: 17, telegram_id: -5, title: 'מרק' }] });
    render(<RecipePicker onClose={vi.fn()} onPick={onPick} />);
    await user.type(await screen.findByRole('searchbox'), 'מרק{Enter}');
    await user.click(await screen.findByRole('button', { name: 'מרק' }));
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ id: 17, telegram_id: -5, servings: undefined }));
  });

  it('copies the displayed items only and lets shoppers undo a hidden checkbox', async () => {
    const user = userEvent.setup();
    const copy = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined);
    mocks.menu.mockResolvedValue({ menu: { user_id: 'owner', name: 'ערב' } });
    activateShopping('owner');
    render(<ShoppingListDisplay owner="owner" menuId={8} />);
    await user.click(await screen.findByRole('checkbox', { name: /רק מה שחסר/ }));
    await user.click(screen.getByText('העתקה, הדפסה ורענון'));
    await user.click(screen.getByRole('button', { name: 'העתקת החסרים' }));
    expect(copy.mock.calls[0][0]).toContain('בצל');
    expect(copy.mock.calls[0][0]).not.toContain('גזר');
    await user.click(screen.getByRole('checkbox', { name: /בצל/ }));
    expect(screen.getByText('כל הפריטים בסל!')).toBeDefined();
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('2');
    await user.click(screen.getByRole('button', { name: 'ביטול סימון' }));
    await waitFor(() => expect(mocks.update.mock.calls).toEqual([[2, true], [2, false]]));
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('1');
  });

  it('does not cache or modify another owner’s list', async () => {
    const user = userEvent.setup();
    mocks.menu.mockResolvedValue({ menu: { user_id: 'other', name: 'ערב' } });
    render(<ShoppingListDisplay owner="owner" menuId={8} />);
    await user.click(await screen.findByRole('checkbox', { name: /בצל/ }));
    expect(mocks.update).not.toHaveBeenCalled();
    expect(sessionStorage.getItem('shopping:snapshot')).toBeNull();
  });
});
