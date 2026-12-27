/**
 * Text tasks: recipe suggestion, reformat, refine, step optimization.
 *
 * Re-exported (unchanged names/signatures) from `src/lib/services/aiService.ts`
 * so routes and existing test mocks keep working.
 *
 * KIE provides GPT and Gemini surfaces. Validate before leaving the
 * provider attempt so a malformed recipe can recover via the configured
 * alternate model. Only validated JSON becomes channel text.
 */
import { supportsThinkingLevel } from './thinking';
import { ThinkingLevel, type Schema } from '@google/genai';
import { ApiError, BadGatewayError } from '@/lib/utils/api-errors';
import { logger } from '@/lib/logger';
import { OPTIMIZED_STEPS_SCHEMA, parseOptimizedSteps } from '@/lib/recipes/optimizedSteps';
import { parseRecipeJson, recipeJsonToChannelText, recipeJsonSchema } from '@/lib/recipes/recipeJson';
import { kieChatText, kieGeminiJson, toStrictJsonSchema } from '@/lib/ai/kie';
import type { AiModelAssignment, AiTask } from '@/lib/ai/models';
import { resolvePlan, runAttempt } from '@/lib/ai/control/runtime';
import { generateJson } from './generate';
import {
  geminiInput,
  type RecipePrompt,
  buildSuggestionPrompt,
  buildReformatPrompt,
  buildRefinePrompt,
  buildOptimizeStepsPrompt,
  type RecipeSuggestionParams
} from './prompts';

async function requestJson(
  { model, provider }: AiModelAssignment, prompt: RecipePrompt, schema: Schema, deadlineMs: number
) {
  const options = { model, deadlineMs };
  if (provider === 'kie') {
    if (model.startsWith('gemini')) {
      return kieGeminiJson({ ...options, prompt: geminiInput(prompt, true), schema });
    }
    return kieChatText({ ...options, ...prompt, schema: toStrictJsonSchema(schema) });
  }

  return generateJson({
    ...options, prompt: geminiInput(prompt, false), schema,
    config: {
      systemInstruction: prompt.instructions,
      // Gemini 2.x rejects thinkingLevel, even for an otherwise valid request.
      ...(supportsThinkingLevel(model) ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {})
    }
  });
}

// Leave 10s of the 60s function limit for auth, validation and serialization.
// Reserve half for recovery, including from invalid structured answers.
async function generateTaskJson<T>(
  task: AiTask, prompt: RecipePrompt, schema: Schema, parse: (text: string) => T | null
): Promise<T | null> {
  const deadline = Date.now() + 50_000;
  const { primary, fallback } = await resolvePlan(task);
  const attempt = (assignment: AiModelAssignment, deadlineMs: number) =>
    runAttempt(task, assignment, async () => parse(await requestJson(assignment, prompt, schema, deadlineMs)));

  if (!fallback) return attempt(primary, deadline);
  try {
    const result = await attempt(primary, deadline - 25_000);
    if (result !== null) return result;
  } catch (error) {
    // An explicit content block must not send the request to another model.
    if ((error instanceof ApiError && error.statusCode === 422) || Date.now() >= deadline) throw error;
  }
  logger.warn({ task, model: primary.model }, 'Trying alternate model after failed recipe generation');
  return attempt(fallback, deadline);
}

async function generateRecipeText(task: AiTask, prompt: RecipePrompt, quickPrep = false): Promise<string> {
  const recipe = await generateTaskJson(task, prompt, recipeJsonSchema(quickPrep), text => {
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
