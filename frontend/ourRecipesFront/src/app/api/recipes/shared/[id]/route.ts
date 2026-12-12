import { prisma } from '@/lib/prisma';
import { matchesRecipeProof } from '@/lib/recipes/share';
import { VISIBLE_RECIPE } from '@/lib/recipes/visibility';
import { recipeSelect, serializeRecipe } from '@/lib/serializers/recipe';
import { validateTelegramId } from '@/lib/utils/api-validation';
import { NotFoundError, handleApiError } from '@/lib/utils/api-errors';
import { successResponse } from '@/lib/utils/api-response';

// A menu grants access only while the recipe belongs to that public menu.
// A direct share grants access only to the revision the sender saw.
export async function GET(request: Request, { params }: { params: { id: string } }) {
  try {
    const telegram_id = validateTelegramId(params.id);
    const menu = request.headers.get('X-Menu-Share');
    const proof = request.headers.get('X-Recipe-Share');
    if (!menu && !proof) throw NotFoundError();
    const recipe = await prisma.recipe.findFirst({
      where: {
        ...VISIBLE_RECIPE, telegram_id,
        ...(menu ? { meal_recipes: { some: { meal: { menu: { share_token: menu, is_public: true } } } } } : {})
      },
      select: recipeSelect
    });
    if (!recipe || (!menu && !matchesRecipeProof(recipe, proof ?? ''))) throw NotFoundError();
    const response = successResponse({ ...serializeRecipe(recipe), user_recipes: [], versions: [] });
    response.headers.set('Cache-Control', 'private, no-store');
    return response;
  } catch (error) {
    return handleApiError(error);
  }
}
