/**
 * Text tasks: recipe suggestion, reformat, refine, step optimization.
 *
 * Re-exported (unchanged names/signatures) from `src/lib/services/aiService.ts`
 * so routes and existing test mocks keep working.
 *
 * KIE provides GPT and Gemini surfaces. Validate before leaving the
 * provider attempt so a malformed recipe can recover through direct
 * Gemini when configured. Only validated JSON becomes channel text.
 */
import { ThinkingLevel, type Schema } from '@google/genai';
import { BadGatewayError } from '@/lib/utils/api-errors';
import { logger } from '@/lib/logger';
import { OPTIMIZED_STEPS_SCHEMA, parseOptimizedSteps } from '@/lib/recipes/optimizedSteps';
import { parseRecipeJson, recipeJsonToChannelText, RECIPE_JSON_SCHEMA } from '@/lib/recipes/recipeJson';
import { kieChatText, kieGeminiJson, toStrictJsonSchema } from '@/lib/ai/kie';
import { getModelFor, GEMINI_TEXT_FALLBACK_MODEL, type AiTask } from '@/lib/ai/models';
import { hasGeminiKey } from './client';
import { generateJson } from './generate';
import {
  KITCHEN_INSTRUCTIONS,
  buildSuggestionPrompt,
  buildReformatPrompt,
  buildRefinePrompt,
  buildOptimizeStepsPrompt,
  type RecipeSuggestionParams
} from './prompts';

// Leave 10s of the 60s function limit for auth, validation and serialization.
// A single provider gets the full generation budget. With two configured,
// reserve half for recovery, including from invalid structured answers.
async function generateTaskJson<T>(
  task: AiTask, prompt: string, schema: Schema, parse: (text: string) => T | null
): Promise<T | null> {
  const assignment = getModelFor(task);
  const deadlineMs = Date.now() + 50_000;

  if (assignment.provider === 'kie') {
    const canRecover = hasGeminiKey();
    const options = { model: assignment.model, deadlineMs: canRecover ? deadlineMs - 25_000 : deadlineMs };
    try {
      const text = assignment.model.startsWith('gemini')
        ? await kieGeminiJson({ ...options, prompt, schema })
        : await kieChatText({
            ...options,
            instructions: KITCHEN_INSTRUCTIONS,
            input: prompt,
            schema: toStrictJsonSchema(schema)
          });
      const result = parse(text);
      if (result !== null || !canRecover) return result;
      logger.warn({ task }, 'Invalid KIE output, falling back to direct Gemini');
    } catch (error) {
      if (!canRecover) throw error;
      const code = (error as { code?: unknown } | null)?.code;
      logger.warn({ task, code: Number.isInteger(code) ? code : undefined }, 'KIE request failed, falling back to direct Gemini');
    }
  }

  const model = assignment.provider === 'gemini' ? assignment.model : GEMINI_TEXT_FALLBACK_MODEL;
  const text = await generateJson({
    model, prompt, schema, deadlineMs,
    // Gemini 2.x rejects thinkingLevel, even for an otherwise valid request.
    config: model.startsWith('gemini-3') ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}
  });
  return parse(text);
}

async function generateRecipeText(task: AiTask, prompt: string, quickPrep = false): Promise<string> {
  const recipe = await generateTaskJson(task, prompt, RECIPE_JSON_SCHEMA, text => {
    const result = parseRecipeJson(text);
    if (!result?.categories.length || !result.preparationTime || !result.difficulty ||
        !/[א-ת]/.test(result.instructions.join(' '))) return null;
    if (quickPrep && result.preparationTime > 30) {
      throw BadGatewayError('ההצעה חורגת מ־30 דקות. נסו לבקש מנה פשוטה יותר.');
    }
    return result;
  });
  if (!recipe) throw BadGatewayError('לא התקבל מתכון מלא בעברית. נסו שוב.');
  return recipeJsonToChannelText(recipe);
}

export async function generateRecipeSuggestion(params: RecipeSuggestionParams): Promise<string> {
  logger.debug('Generating recipe suggestion');

  const text = await generateRecipeText('suggest', buildSuggestionPrompt(params), params.quickPrep);

  logger.info('Recipe suggestion generated');
  return text;
}

export async function reformatRecipe(text: string): Promise<string> {
  logger.debug({ textLength: text.length }, 'Reformatting recipe');

  const result = await generateRecipeText('reformat', buildReformatPrompt(text));

  logger.info('Recipe reformatted');
  return result;
}

export async function refineRecipe(recipeText: string, refinementRequest: string): Promise<string> {
  logger.debug({ requestLength: refinementRequest.length }, 'Refining recipe');

  const result = await generateRecipeText('refine', buildRefinePrompt(recipeText, refinementRequest));

  logger.info('Recipe refined');
  return result;
}

export async function optimizeRecipeSteps(recipeText: string): Promise<unknown> {
  return generateTaskJson('optimize_steps', buildOptimizeStepsPrompt(recipeText), OPTIMIZED_STEPS_SCHEMA, text => {
    try {
      return parseOptimizedSteps(JSON.parse(text));
    } catch {
      return null;
    }
  });
}
