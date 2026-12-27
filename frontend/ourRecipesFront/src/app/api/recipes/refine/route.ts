/**
 * POST /api/recipes/refine
 * AI refinement of recipe based on feedback
 */
import { aiErrorResponse } from '@/lib/ai/apiError';
import { readTextFields } from '@/lib/ai/gemini/requestText';
import { NextRequest } from 'next/server';
import { refineRecipe } from '@/lib/services/aiService';
import { parseRecipeMessage } from '@/lib/recipes/parser';
import { serializePreviewFromParsed } from '@/lib/serializers/recipePreview';
import { successResponse } from '@/lib/utils/api-response';
import { logger } from '@/lib/logger';

export async function POST(request: NextRequest) {
  try {
    const body = await readTextFields(request, 'recipeText', 'refinementRequest');

    logger.debug({ requestLength: body.refinementRequest.length }, 'Refining recipe');

    const refinedRecipe = await refineRecipe(body.recipeText, body.refinementRequest);

    logger.info('Recipe refined successfully');

    const recipe = serializePreviewFromParsed(parseRecipeMessage(refinedRecipe));
    return successResponse({ message: refinedRecipe, recipe });
  } catch (error) {
    return aiErrorResponse('refine', error);
  }
}

// AI generation is slower than the platform default.
export const maxDuration = 60; // 60 seconds (Vercel)
