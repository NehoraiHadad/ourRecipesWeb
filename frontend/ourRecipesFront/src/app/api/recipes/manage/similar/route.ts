import type { NextRequest } from 'next/server';
import { requireEditPermission, authErrorResponse } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { compareRecipe, draftIndex, type SimilarMatch, type SimilarResult } from '@/lib/recipes/similarRecipes';
import { VISIBLE_RECIPE } from '@/lib/recipes/visibility';
import { structuredIngredientsOf } from '@/lib/serializers/recipe';
import { BadRequestError, handleApiError } from '@/lib/utils/api-errors';
import { parseBody } from '@/lib/utils/api-validation';
import { successResponse } from '@/lib/utils/api-response';

const batch = 250;
const limit = 5000;
const maxResults = 3;

export async function POST(request: NextRequest) {
  try {
    const auth = await requireEditPermission(request);
    if (!auth.ok) return authErrorResponse(auth);
    const body = await parseBody<{ title?: unknown; ingredients?: unknown }>(request);
    if (typeof body?.title !== 'string' || body.title.length > 500 ||
        typeof body.ingredients !== 'string' || body.ingredients.length > 16000 ||
        body.ingredients.split('\n').length > 200) throw BadRequestError('טיוטה לא תקינה או ארוכה מדי');
    const draft = draftIndex(body.title, body.ingredients);
    if (!draft.items.size) throw BadRequestError('יש לציין מצרכים להשוואה');

    // Keep the full draft and ingredient lists out of logs and responses.
    // Page by immutable ID, retaining only the top three comparisons.
    const top: { score: number; match: SimilarMatch }[] = [];
    let scanned = 0;
    let partial = false;
    let before: number | undefined;
    while (scanned < limit) {
      const rows = await prisma.recipe.findMany({
        where: { ...VISIBLE_RECIPE, ...(before !== undefined && { id: { lt: before } }) },
        select: { id: true, telegram_id: true, title: true, ingredients_list: true },
        orderBy: { id: 'desc' }, take: batch + 1
      });
      for (const row of rows.slice(0, batch)) {
        before = row.id;
        scanned++;
        const candidate = compareRecipe(draft, { telegramId: row.telegram_id, title: row.title,
          ingredients: structuredIngredientsOf(row.ingredients_list) });
        if (!candidate) continue;
        top.push(candidate);
        top.sort((a, b) => b.score - a.score);
        if (top.length > maxResults) top.pop();
      }
      if (rows.length <= batch) break;
      if (scanned >= limit) partial = true;
    }
    return successResponse<SimilarResult>({ matches: top.map(item => item.match), scanned, partial });
  } catch (error) {
    return handleApiError(error);
  }
}
