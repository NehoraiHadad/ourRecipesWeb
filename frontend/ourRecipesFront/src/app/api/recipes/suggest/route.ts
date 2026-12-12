/**
 * POST /api/recipes/suggest
 * AI recipe suggestion based on preferences
 */
import { z } from 'zod';
import { NextRequest } from 'next/server';
import { generateRecipeSuggestion } from '@/lib/services/aiService';
import { normalizeMealTypes } from '@/lib/ai/gemini/prompts';
import { parseRecipeMessage } from '@/lib/recipes/parser';
import { serializePreviewFromParsed } from '@/lib/serializers/recipePreview';
import { successResponse } from '@/lib/utils/api-response';
import { BadRequestError, handleApiError } from '@/lib/utils/api-errors';
import { logger } from '@/lib/logger';

const mealName = z.string().trim().max(100);
const suggestionInput = z.object({
  mealType: z.union([mealName, z.array(mealName).max(12)]).optional(),
  ingredients: z.string().trim().max(4000).optional(),
  quickPrep: z.boolean().optional(),
  childFriendly: z.boolean().optional(),
  additionalRequests: z.string().trim().max(2000).optional()
});

export async function POST(request: NextRequest) {
  try {
    const parsed = suggestionInput.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      throw BadRequestError('בדקו את סוג הארוחה, רשימת המצרכים והבקשות הנוספות.');
    }
    const body = parsed.data;
    const suggestion = await generateRecipeSuggestion({
      ...body,
      mealType: normalizeMealTypes(body.mealType)
    });

    logger.info('Recipe suggestion generated successfully');

    // Parsed here, server-side, so the client never re-parses channel text
    // (STRUCTURE_REFACTOR_TASKS.md §D2) — it renders `recipe` directly.
    const recipe = serializePreviewFromParsed(parseRecipeMessage(suggestion));
    return successResponse({ message: suggestion, recipe });
  } catch (error) {
    logger.error({ error }, 'Failed to generate recipe suggestion');
    return handleApiError(error);
  }
}

// AI generation is slower than the platform default.
export const maxDuration = 60; // 60 seconds (Vercel)
