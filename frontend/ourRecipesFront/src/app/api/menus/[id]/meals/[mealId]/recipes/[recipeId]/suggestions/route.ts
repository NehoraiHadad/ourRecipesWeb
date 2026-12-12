/**
 * GET /api/menus/:id/meals/:mealId/recipes/:recipeId/suggestions
 * Alternative recipe suggestions for replacing a recipe in a meal.
 * Owner OR public menu.
 * Port of `get_recipe_suggestions` (`routes/menus.py`) +
 * `MenuPlannerService.suggest_recipe_replacement`.
 */
import { NextRequest } from 'next/server';
import { conflictsWithDiet } from '@/lib/ai/menu/dietary';
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { PLANNABLE_RECIPE } from '@/lib/recipes/visibility';
import { requireAuth, authErrorResponse } from '@/lib/auth';
import { handleApiError, NotFoundError, ForbiddenError } from '@/lib/utils/api-errors';
import { validateId } from '@/lib/utils/api-validation';
import { logger } from '@/lib/logger';
import { difficultyToValue } from '@/lib/serializers/menu';

interface RouteParams {
  params: { id: string; mealId: string; recipeId: string };
}

/** Saved menus use both legacy English roles and the planner's Hebrew labels. */
function courseKeywords(course: string | null) {
  const role = course?.trim().toLowerCase() ?? '';
  if (/salad|סלט/.test(role)) return ['סלט', 'ירקות'];
  if (/soup|מרק/.test(role)) return ['מרק'];
  if (/appetizer|ראשונ|פתיח/.test(role)) return ['ראשונ', 'פתיח', 'סלט', 'מרק'];
  if (/main|עיקר/.test(role)) return ['בשר', 'עוף', 'דג', 'עיקרי', 'פסטה', 'פשטיד', 'קציצ'];
  if (/side|תוספ/.test(role)) return ['תוספ', 'אורז', 'פסטה', 'ירקות', 'תפוחי אדמה'];
  if (/dessert|קינוח/.test(role)) return ['קינוח', 'עוג', 'מתוק', 'מוס'];
  return [];
}

export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const auth = await requireAuth(request);
    if (!auth.ok) return authErrorResponse(auth);

    const menuId = validateId(params.id);
    const mealId = validateId(params.mealId);
    const recipeId = validateId(params.recipeId);

    const menu = await prisma.menu.findUnique({
      where: { id: menuId },
      select: { id: true, user_id: true, is_public: true, dietary_type: true }
    });
    if (!menu) throw NotFoundError('Menu not found');
    if (menu.user_id !== auth.session.sub && !menu.is_public) throw ForbiddenError('Access denied');

    const mealRecipe = await prisma.mealRecipe.findFirst({
      where: { menu_meal_id: mealId, recipe_id: recipeId, meal: { menu_id: menuId } },
      select: { course_type: true }
    });
    if (!mealRecipe) throw NotFoundError('Recipe not found in meal');

    const conditions: Prisma.RecipeWhereInput[] = [];

    // Require positive evidence when a diet was requested. A tagged parve
    // dish can accompany either kind of meal (especially sides and desserts).
    if (menu.dietary_type) {
      const tags = ['פרווה', 'פרוה', 'טבעונ'];
      if (menu.dietary_type === 'MEAT') tags.push('בשר', 'עוף', 'דגים');
      if (menu.dietary_type === 'DAIRY') tags.push('חלבי', 'גבינ');
      conditions.push({ OR: tags.map(tag => ({ categories: { contains: tag } })) });
    }

    const keywords = courseKeywords(mealRecipe.course_type);
    if (keywords.length > 0) {
      conditions.push({ OR: keywords.flatMap(keyword => [
        { categories: { contains: keyword } }, { title: { contains: keyword } }
      ]) });
    }

    const suggestions = await prisma.recipe.findMany({
      where: {
        ...PLANNABLE_RECIPE,
        id: { not: recipeId },
        meal_recipes: { none: { meal: { menu_id: menuId } } },
        AND: conditions
      },
      select: {
        id: true,
        telegram_id: true,
        title: true,
        categories: true,
        difficulty: true,
        cooking_time: true,
        preparation_time: true,
        image_url: true
      },
      orderBy: { id: 'desc' },
      take: 40
    });

    const compatible = suggestions
      .filter(recipe => !conflictsWithDiet(recipe.categories, menu.dietary_type))
      .slice(0, 10);

    return Response.json({
      suggestions: compatible.map((r) => ({
        id: r.id,
        telegram_id: r.telegram_id,
        title: r.title,
        categories: r.categories,
        difficulty: difficultyToValue(r.difficulty),
        cooking_time: r.cooking_time,
        preparation_time: r.preparation_time,
        image_url: r.image_url
      }))
    });
  } catch (error) {
    logger.error({ error }, 'Error getting recipe suggestions');
    return handleApiError(error);
  }
}
