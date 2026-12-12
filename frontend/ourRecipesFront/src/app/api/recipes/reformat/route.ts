/**
 * POST /api/recipes/reformat
 * AI reformatting of recipe text
 */
import { readTextFields } from '@/lib/ai/gemini/requestText';
import { NextRequest } from 'next/server';
import { reformatRecipe } from '@/lib/services/aiService';
import { successResponse } from '@/lib/utils/api-response';
import { handleApiError } from '@/lib/utils/api-errors';
import { logger } from '@/lib/logger';

export async function POST(request: NextRequest) {
  try {
    const body = await readTextFields(request, 'text');

    logger.debug({ textLength: body.text.length }, 'Reformatting recipe');

    const reformattedText = await reformatRecipe(body.text);

    logger.info('Recipe reformatted successfully');

    return successResponse({ message: reformattedText });
  } catch (error) {
    logger.error({ error }, 'Failed to reformat recipe');
    return handleApiError(error);
  }
}

// AI generation is slower than the platform default.
export const maxDuration = 60; // 60 seconds (Vercel)
