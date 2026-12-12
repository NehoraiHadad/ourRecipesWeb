// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { Prisma } from '@prisma/client';
import type { StructuredIngredient } from '@/lib/recipes/ingredientParser';
import { generateShoppingList } from '@/lib/services/shoppingListService';

async function quantities(ingredients: StructuredIngredient[], servings = 4) {
  const createMany = vi.fn();
  const tx = {
    menu: {
      findUnique: async () => ({
        total_servings: servings,
        meals: [{ recipes: ingredients.map(ingredient => ({
          recipe: { servings: 4, ingredients_list: [ingredient] }
        })) }]
      })
    },
    shoppingListItem: { findMany: async () => [], deleteMany: vi.fn(), createMany }
  } as unknown as Prisma.TransactionClient;
  await generateShoppingList(7, tx);
  const created: Array<{ quantity: string; notes: string | null }> = createMany.mock.calls[0][0].data;
  return created.map(item => [item.quantity, item.notes]);
}

describe('metric amounts in shopping lists', () => {
  it('converts the entire prior accumulation and scales mixed measures regardless of order', async () => {
    const entries = [
      { name: 'קמח', quantity: '1/2', unit: 'ק״ג' },
      { name: 'קמח', quantity: 1, unit: 'ק״ג' },
      { name: 'קמח', quantity: 3, unit: 'g' },
      { name: 'קמח', quantity: 1, unit: 'kg' }
    ];
    expect(await quantities(entries, 8)).toEqual([['5006 גרם', null]]);
    expect(await quantities(entries.reverse(), 8)).toEqual([['5006 גרם', null]]);
  });

  it('keeps volume, weight, preparation notes, cups and ranges distinct', async () => {
    const entries = [
      { name: 'שמן', quantity: '1/2', unit: 'ליטר' },
      { name: 'שמן', quantity: 25, unit: 'מ"ל' },
      { name: 'שמן', quantity: 75, unit: 'mL' },
      { name: 'שמן', quantity: 150, unit: 'גרם' },
      { name: 'שמן', quantity: '2-3', unit: 'ליטרים' },
      { name: 'שמן', quantity: 1, unit: 'כוס' },
      { name: 'שמן', quantity: 10, unit: 'מ״ל', note: 'לשימון' }
    ];
    expect(await quantities(entries)).toEqual([
      ['600 מ״ל', null], ['150 גרם', null], ['2-3 ליטרים', null], ['1 כוס', null], ['10 מ״ל', 'לשימון']
    ]);
  });

  it.each(['ק"ג', 'קילו', 'kg', 'מ"ל', 'ליטרים', 'L'])('keeps a single unit of %s unchanged', async unit => {
    const item = { name: 'מוצר', unit, quantity: 1 };
    expect(await quantities([item, item])).toEqual([['2 ' + unit, null]]);
  });
});
