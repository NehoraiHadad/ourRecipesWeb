/**
 * POST /api/menus/generate-preview
 * Generate menu preview using AI (without saving)
 */
import { aiErrorResponse } from '@/lib/ai/apiError';
import { z } from 'zod';
import { NextRequest } from 'next/server';
import { generateMenuPreview } from '@/lib/ai/menu';
import { buildMenuPreview } from '@/lib/menus/menuPreview';
import { successResponse } from '@/lib/utils/api-response';
import { BadGatewayError, BadRequestError } from '@/lib/utils/api-errors';
import { prisma } from '@/lib/prisma';
import { PLANNABLE_RECIPE } from '@/lib/recipes/visibility';
import { logger } from '@/lib/logger';

const previewRequest = z.object({
  name: z.string().trim().min(1).max(200),
  description: z.string().trim().max(2000).optional(),
  event_type: z.string().trim().max(100).optional(),
  servings: z.number().int().min(1).max(50).default(4),
  dietary_type: z.enum(['meat', 'dairy', 'pareve']).optional(),
  meal_types: z.array(z.string().trim().min(1).max(100)).min(1).max(12),
  special_requests: z.string().trim().max(2000).optional()
});

export async function POST(request: NextRequest) {
  try {
    const parsed = previewRequest.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      throw BadRequestError('בדקו את שם התפריט, את הארוחות ואת מספר הסועדים (1 עד 50).');
    }
    const preferences = parsed.data;
    logger.info({ meals: preferences.meal_types.length }, 'Menu preview request');

    // Pre-check: Verify we have enough recipes
    const availableRecipes = await prisma.recipe.count({ where: PLANNABLE_RECIPE });

    if (availableRecipes < 5) {
      throw BadRequestError(
        `לתכנון תפריט נדרשים לפחות 5 מתכונים. כרגע זמינים ${availableRecipes}.`
      );
    }

    logger.debug({ availableRecipes }, 'Recipe count check passed');

    const menuPlan = await generateMenuPreview(preferences);
    return successResponse({ preview: await buildMenuPreview(menuPlan), preferences });
  } catch (error) {
    if (error instanceof Error && error.name === 'MenuPlanFormatError') {
      return aiErrorResponse('generate-preview', BadGatewayError(error.message));
    }
    return aiErrorResponse('generate-preview', error);
  }
}

// The agent session runs 60-150s in production (a 120s cap produced an
// intermittent 504 on 2026-08-25); must cover the client's 240s timeout
// (`menuService.generateMenuPreview`) or Vercel kills the function first.
// Fluid Compute makes the I/O-wait time nearly free.
export const maxDuration = 300;
