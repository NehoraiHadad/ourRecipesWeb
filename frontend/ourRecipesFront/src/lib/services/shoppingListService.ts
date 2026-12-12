/**
 * Shopping List Service
 * Generates shopping list from menu's recipes
 */
import type { Prisma } from '@prisma/client';
import { quantityAsNumber } from '@/lib/recipes/ingredientParser';
import { formatScaledQuantity } from '@/lib/recipes/servingsScale';
import { logger } from '@/lib/logger';
import { structuredIngredientsOf } from '@/lib/serializers/recipe';

interface IngredientGroup {
  [category: string]: {
    id?: number;
    ingredient_name: string;
    quantity: string | null;
    at_home?: boolean;
    is_checked: boolean;
    notes: string | null;
  }[];
}

// A mixed group uses the smaller unit, so 1 kg + 3 g stays 1003 g
// through the two-decimal recipe formatter. Do not convert cups to metric.
function metricUnit(unit: string) {
  const normalized = unit.toLowerCase().replace(/["'׳״’“”]/g, '').replace(/\.$/, '').replace(/\s+/g, ' ');
  if (/^(kg|kilograms?|קג|קילו|קילוגרם|קילוגרמים|קילו גרם)$/.test(normalized)) return { base: 'גרם', factor: 1000 };
  if (/^(g|gr|grams?|גר|גרם|גרמים)$/.test(normalized)) return { base: 'גרם', factor: 1 };
  if (/^(l|liters?|litres?|ליטר|ליטרים)$/.test(normalized)) return { base: 'מ״ל', factor: 1000 };
  if (/^(ml|milliliters?|millilitres?|מל|מיליליטר|מיליליטרים|מילי ליטר)$/.test(normalized)) return { base: 'מ״ל', factor: 1 };
  return null;
}

/**
 * Generate shopping list from menu's recipes
 */
export async function generateShoppingList(menuId: number, tx: Prisma.TransactionClient): Promise<IngredientGroup> {
  logger.debug({ menuId }, 'Generating shopping list');

  // Get menu with all recipes
  const menu = await tx.menu.findUnique({
    where: { id: menuId },
    include: {
      meals: {
        include: {
          recipes: {
            include: {
              recipe: {
                select: {
                  id: true,
                  servings: true,
                  ingredients_list: true
                }
              }
            }
          }
        }
      }
    }
  });

  if (!menu) {
    throw new Error('Menu not found');
  }

  // Unit and preparation notes are significant. Never infer a weight from a volume.
  const groups = new Map<string, {
    name: string; unit: string; note: string; total: number | null; literal: string
  }>();
  for (const meal of menu.meals) {
    for (const course of meal.recipes) {
      const { recipe } = course;
      const target = course.servings ?? menu.total_servings;
      const base = recipe.servings;
      const scale = base && base > 0 && target > 0 ? target / base : 1;
      for (const ing of structuredIngredientsOf(recipe.ingredients_list)) {
        const name = ing.name.trim();
        if (!name) continue;
        const unit = ing.unit?.trim() ?? '';
        const amount = quantityAsNumber(ing);
        const note = [ing.note, !base ? 'מספר מנות המקור לא ידוע' :
          amount === null && scale !== 1 ? 'יש להתאים את הכמות ידנית' : ''].filter(Boolean).join(' · ');
        // Keep ranges and free text separate, even for repeated occurrences.
        const metric = amount === null ? null : metricUnit(unit);
        const key = JSON.stringify([name, metric?.base ?? unit, note, amount === null ? groups.size : null]);
        const previous = groups.get(key);
        // Preserve the original spelling and magnitude for homogeneous groups.
        // On the first mixed pair convert the accumulated amount as well.
        const mixed = metric && previous && previous.unit !== unit;
        const priorFactor = mixed ? metricUnit(previous.unit)?.factor ?? 1 : 1;
        const total = amount === null ? null :
          (previous?.total ?? 0) * priorFactor + amount * scale * (mixed ? metric.factor : 1);
        groups.set(key, {
          name, unit: mixed ? metric.base : unit, note, total, literal: String(ing.quantity ?? '')
        });
      }
    }
  }

  const checked = await tx.shoppingListItem.findMany({
    where: { menu_id: menuId, is_checked: true }
  });
  const itemsToCreate = Array.from(groups.values(), ({ name, unit, note, total, literal }) => {
    const value = total === null ? literal : formatScaledQuantity(total) || String(total);
    const quantity = [value, unit].filter(Boolean).join(' ') || null;
    const notes = note || null;
    const index = checked.findIndex(item => item.ingredient_name === name &&
      item.quantity === quantity && item.notes === notes);
    const atHome = index >= 0 && checked.splice(index, 1)[0].at_home;
    return { menu_id: menuId, ingredient_name: name, quantity, notes,
      category: categorizeIngredient(name), ...(atHome ? { at_home: true } : {}), is_checked: index >= 0 };
  });

  await tx.shoppingListItem.deleteMany({ where: { menu_id: menuId } });
  if (itemsToCreate.length > 0) {
    await tx.shoppingListItem.createMany({
      data: itemsToCreate
    });
  }

  return readShoppingList(menuId, tx);
}

export async function readShoppingList(menuId: number, tx: Prisma.TransactionClient): Promise<IngredientGroup> {
  const items = await tx.shoppingListItem.findMany({
    where: { menu_id: menuId },
    orderBy: [
      { category: 'asc' },
      { ingredient_name: 'asc' }
    ]
  });

  const groupedByCategory: IngredientGroup = {};
  items.forEach(item => {
    const category = item.category || 'אחר';
    if (!groupedByCategory[category]) {
      groupedByCategory[category] = [];
    }
    groupedByCategory[category].push({
      id: item.id,
      ingredient_name: item.ingredient_name,
      quantity: item.quantity,
      ...(item.at_home ? { at_home: true } : {}),
      is_checked: item.is_checked,
      notes: item.notes
    });
  });

  logger.info(
    { menuId, totalItems: items.length, categories: Object.keys(groupedByCategory).length },
    'Shopping list loaded'
  );

  return groupedByCategory;
}

/**
 * Categorize ingredient based on name (simple heuristic)
 */
function categorizeIngredient(name: string): string {
  const lowerName = name.toLowerCase();

  // Vegetables
  if (/עגבני|מלפפון|פלפל|בצל|שום|גזר|תפוח אדמה|בטטה|דלעת|חציל|זוקיני|ברוקולי|כרוב|חסה/.test(lowerName)) {
    return 'ירקות';
  }

  // Fruits
  if (/תפוח|בננה|תפוז|לימון|אבטיח|מלון|אגס|אפרסק|שזיף|תות/.test(lowerName)) {
    return 'פירות';
  }

  // Meat & Protein
  if (/עוף|בשר|דג|טונה|סלמון|סטייק|שניצל|קציצה|נקניק|נתח|חזה/.test(lowerName)) {
    return 'בשר ודגים';
  }

  // Dairy
  if (/חלב|גבינ|יוגורט|שמנת|חמאה|קוטג|צהובה|לבנה|מוצרלה/.test(lowerName)) {
    return 'מוצרי חלב';
  }

  // Grains & Bread
  if (/לחם|פיתה|חלה|פסטה|אורז|בורגול|קוסקוס|קמח|קוואקר/.test(lowerName)) {
    return 'דגנים ולחמים';
  }

  // Spices & Condiments
  if (/מלח|פלפל|כמון|פפריקה|כורכום|קינמון|סוכר|תבלין|רוטב|קטשופ|מיונז|חומץ|שמן/.test(lowerName)) {
    return 'תבלינים ורטבים';
  }

  // Default
  return 'אחר';
}
