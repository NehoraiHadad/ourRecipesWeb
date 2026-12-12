import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import WeeklyPlanner, { weekDays } from '@/components/menu/WeeklyPlanner';
import CookingTimeline from '@/components/menu/CookingTimeline';
import { clockLabel, cookingTimeline, minutesAt } from '@/components/menu/timelineMath';
import type { MealRecipe, Menu, MenuMeal } from '@/types';

const menu: Menu = {
  id: 12, user_id: 'A', name: 'ארוחת חג', total_servings: 4,
  is_public: false, share_token: 'private', created_at: '2026-05-05'
};
const other = { ...menu, user_id: 'B', id: 13, name: 'ארוחה אחרת' };
const course = (id: number, preparation_time?: number, cooking_time?: number): MealRecipe => ({
  id, recipe_id: id, course_order: id, menu_meal_id: 1, created_at: '2026-05-05',
  recipe: { id, title: 'מתכון ' + id, telegram_id: -id, preparation_time, cooking_time }
});
const meal: MenuMeal = {
  id: 1, menu_id: 12, meal_type: 'ערב', meal_order: 1, created_at: '2026-05-05',
  recipes: [course(1, 5), course(2, 10, 25), course(3, undefined, 12)]
};

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('calendar planner', () => {
  it('keeps Sunday to Saturday local dates through New Year', () => {
    const date = new Date(2026, 0, 1);
    expect(weekDays(date, 0)[0].key).toBe('2025-12-28');
    expect(weekDays(date, 1)[0].key).toBe('2026-01-04');
  });

  it('persists menu ids for each owner and week and allows removal with a select', async () => {
    const user = userEvent.setup();
    function planner(owner: string) {
      return <WeeklyPlanner key={owner} menus={[menu, other]} owner={owner} more={false} />;
    }
    const { rerender } = render(planner('A'));
    const day = () => screen.getByRole<HTMLSelectElement>('combobox', { name: /תפריט ליום ראשון/ });
    await user.click(screen.getByText(/תכנון שבועי/));
    await user.selectOptions(day(), '12');
    await user.click(screen.getByText('שבוע הבא'));
    expect(day().value).toBe('');
    rerender(planner('B'));
    expect(day().value).toBe('');
    expect(screen.queryByText('ארוחת חג')).toBeNull();
    rerender(planner('A'));
    expect(day().value).toBe('12');
    await user.selectOptions(day(), '');
    expect(day().value).toBe('');
    expect(localStorage.getItem('menu-week:v1:A')).toBe('{}');
  });

  it('accepts drags for loaded owner menus only', () => {
    render(<WeeklyPlanner menus={[menu, other]} owner="A" more={false} />);
    const target = screen.getByRole<HTMLSelectElement>('combobox', { name: /תפריט ליום ראשון/ });
    const transfer = { setData: vi.fn(), getData: vi.fn() };
    fireEvent.dragStart(screen.getByText(/⠿/), { dataTransfer: transfer });
    expect(transfer.setData).toHaveBeenCalledWith('application/x-recipe-menu-id', '12');
    transfer.getData.mockReturnValueOnce('13').mockReturnValueOnce('12');
    fireEvent.drop(target, { dataTransfer: transfer });
    expect(target.value).toBe('');
    fireEvent.drop(target, { dataTransfer: transfer });
    expect(target.value).toBe('12');
  });
});

describe('cooking timeline', () => {
  it('sorts starts, handles midnight and keeps missing durations unscheduled', () => {
    const result = cookingTimeline(meal.recipes, '00:15', {});
    expect(result.ordered.map(item => item.start)).toEqual([-20, 10]);
    expect(clockLabel(-20)).toBe('23:40 · יום קודם');
    expect(result.unknown.map(item => item.course.id)).toEqual([3]);
    expect(minutesAt('25:99')).toBeNull();
    expect(minutesAt('00:00')).toBe(0);
  });

  it('recalculates from the desired time and manual duration and opens signed recipe ids', async () => {
    const user = userEvent.setup();
    const open = vi.fn();
    render(<CookingTimeline meal={meal} onOpenRecipe={open} />);
    await user.click(screen.getByText(/תכנון זמני הבישול/));
    fireEvent.change(screen.getByLabelText('שעת הגשה רצויה'), { target: { value: '19:00' } });
    expect(screen.getByText('18:25')).toBeDefined();
    await user.click(screen.getByText('השלמה ועריכה של זמני המנות'));
    await user.type(screen.getByLabelText('מתכון 3 · דקות'), '45');
    expect(screen.getByText('18:15')).toBeDefined();
    await user.click(screen.getByRole('button', { name: 'מתכון 3' }));
    expect(open).toHaveBeenCalledWith(-3);
    expect(meal.recipes[2].recipe?.preparation_time).toBeUndefined();
  });
});
