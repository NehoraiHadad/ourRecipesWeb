/**
 * PUT /api/menus/:id/meals/:mealId/recipes/:recipeId
 * Replace a recipe in a meal. Owner only.
 * Port of `replace_recipe` (`routes/menus.py`).
 *
 * DELETE /api/menus/:id/meals/:mealId/recipes/:recipeId
 * Remove a recipe from a meal. Owner only.
 * Port of `delete_recipe_from_meal` (`routes/menus.py`).
 */
import { NextRequest } from 'next/server';
import { PLANNABLE_RECIPE } from '@/lib/recipes/visibility';
import { prisma } from '@/lib/prisma';
import { requireAuth, authErrorResponse } from '@/lib/auth';
import { handleApiError, BadRequestError, NotFoundError, ForbiddenError } from '@/lib/utils/api-errors';
import { validateId } from '@/lib/utils/api-validation';
import { logger } from '@/lib/logger';
import { generateShoppingList } from '@/lib/services/shoppingListService';
import { recipeSummarySelect, serializeMealRecipe } from '@/lib/serializers/menu';

interface RouteParams {
  params: { id: string; mealId: string; recipeId: string };
}

async function assertOwner(menuId: number, userId: string) {
  const menu = await prisma.menu.findUnique({ where: { id: menuId }, select: { user_id: true } });
  if (!menu) throw NotFoundError('Menu not found');
  if (menu.user_id !== userId) throw ForbiddenError('Access denied');
}

export async function PUT(request: NextRequest, { params }: RouteParams) {
  try {
    const auth = await requireAuth(request);
    if (!auth.ok) return authErrorResponse(auth);

    const menuId = validateId(params.id);
    const mealId = validateId(params.mealId);
    const recipeId = validateId(params.recipeId);
    const body = (await request.json().catch(() => ({}))) as { new_recipe_id?: number };

    await assertOwner(menuId, auth.session.sub);

    const mealRecipe = await prisma.mealRecipe.findFirst({
      where: { menu_meal_id: mealId, recipe_id: recipeId, meal: { menu_id: menuId } }
    });
    if (!mealRecipe) throw NotFoundError('Recipe not found in meal');

    if (!body.new_recipe_id) throw BadRequestError('new_recipe_id is required');

    const replacement = await prisma.recipe.findFirst({
      where: { ...PLANNABLE_RECIPE, id: body.new_recipe_id }, select: { id: true }
    });
    if (!replacement) throw NotFoundError('Recipe not found');
    const { updated, shoppingList } = await prisma.$transaction(async tx => {
      const updated = await tx.mealRecipe.update({
        where: { id: mealRecipe.id },
        data: { recipe_id: replacement.id },
        include: { recipe: { select: recipeSummarySelect } }
      });
      const shoppingList = await generateShoppingList(menuId, tx);
      return { updated, shoppingList };
    }, { isolationLevel: 'Serializable' });

    logger.info({ menuId, mealId, oldRecipeId: recipeId, newRecipeId: body.new_recipe_id }, 'Recipe replaced in meal');

    return Response.json({
      success: true,
      meal_recipe: serializeMealRecipe(updated),
      shopping_list: shoppingList
    });
  } catch (error) {
    logger.error({ error }, 'Error replacing recipe');
    return handleApiError(error);
  }
}

export async function DELETE(request: NextRequest, { params }: RouteParams) {
  try {
    const auth = await requireAuth(request);
    if (!auth.ok) return authErrorResponse(auth);

    const menuId = validateId(params.id);
    const mealId = validateId(params.mealId);
    const recipeId = validateId(params.recipeId);

    await assertOwner(menuId, auth.session.sub);

    const mealRecipe = await prisma.mealRecipe.findFirst({
      where: { menu_meal_id: mealId, recipe_id: recipeId, meal: { menu_id: menuId } }
    });
    if (!mealRecipe) throw NotFoundError('Recipe not found in meal');

    const shoppingList = await prisma.$transaction(async tx => {
      await tx.mealRecipe.delete({ where: { id: mealRecipe.id } });
      const shoppingList = await generateShoppingList(menuId, tx);
      return shoppingList;
    }, { isolationLevel: 'Serializable' });

    logger.info({ menuId, mealId, recipeId }, 'Recipe deleted from meal');

    return Response.json({
      success: true,
      message: 'Recipe deleted successfully',
      shopping_list: shoppingList
    });
  } catch (error) {
    logger.error({ error }, 'Error deleting recipe from meal');
    return handleApiError(error);
  }
}
