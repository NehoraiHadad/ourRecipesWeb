import { prisma } from '@/lib/prisma';
import { VISIBLE_RECIPE } from '@/lib/recipes/visibility';
import { recipeSelect, serializeRecipe } from '@/lib/serializers/recipe';
import { validateTelegramId } from '@/lib/utils/api-validation';
import { BadRequestError, handleApiError } from '@/lib/utils/api-errors';
import { successResponse } from '@/lib/utils/api-response';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const ids = new URL(request.url).searchParams.get('ids')?.split(',');
    if (!ids?.length || ids.length > 100) throw BadRequestError('Invalid list of recipes');
    const rows = await prisma.recipe.findMany({
      where: { ...VISIBLE_RECIPE, telegram_id: { in: ids.map(validateTelegramId) } },
      select: recipeSelect
    });
    return successResponse(rows.map(serializeRecipe));
  } catch (error) {
    return handleApiError(error);
  }
}
