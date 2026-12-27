/**
 * Turn the agent's free-text conclusion into a typed `MenuPlan`.
 *
 * Done as a separate `generateContent` call with `responseMimeType:
 * 'application/json'` + `responseSchema`, because the Gemini API rejects a
 * response schema on a request that also declares function-calling tools —
 * the chat session keeps its tools, this call keeps the schema. No JSON is
 * ever fished out of prose with a regex (the old failure mode: a model that
 * wrapped its answer in commentary produced `Failed to generate valid menu
 * plan` for the user).
 */
import { logger } from '@/lib/logger';
import { generateJson } from '@/lib/ai/gemini/generate';
import { kieGeminiJson } from '@/lib/ai/kie';
import { hasGeminiKey } from '@/lib/ai/gemini/client';
import { getModelFor, GEMINI_TEXT_FALLBACK_MODEL, type AiModelAssignment } from '@/lib/ai/models';
import { buildFinalizePrompt } from './prompt';
import { MENU_PLAN_SCHEMA, parseMenuPlan } from './schema';
import type { MenuPlan, MenuPreferences } from './types';

export class MenuPlanFormatError extends Error {
  constructor(message = 'התפריט שנוצר אינו בפורמט תקין') {
    super(message);
    this.name = 'MenuPlanFormatError';
  }
}

/**
 * Same KIE-first / direct-Gemini-fallback routing as the other text tasks
 * (`gemini/textTasks.ts#generateStepsJson`), keyed off the menu agent's
 * assignment so the finalize call rides the same provider as the session.
 */
async function generatePlanJson(prompt: string, assignment: AiModelAssignment, deadlineMs: number): Promise<string> {
  if (assignment.provider === 'kie') {
    // A slow first provider must leave time for a direct attempt.
    const now = Date.now();
    const reserveMs = hasGeminiKey() ? Math.min(25_000, Math.max(0, Math.floor((deadlineMs - now) / 2))) : 0;
    try {
      return await kieGeminiJson({
        model: assignment.model, prompt, deadlineMs: deadlineMs - reserveMs, schema: MENU_PLAN_SCHEMA
      });
    } catch (error) {
      if (!hasGeminiKey() || Date.now() >= deadlineMs) throw error;
      logger.warn('KIE finalize call failed, falling back to direct Gemini');
      return generateJson({ model: GEMINI_TEXT_FALLBACK_MODEL, prompt, deadlineMs, schema: MENU_PLAN_SCHEMA });
    }
  }

  return generateJson({ model: assignment.model, prompt, deadlineMs, schema: MENU_PLAN_SCHEMA });
}

/**
 * Numbers such as guest counts and cooking times may coincide with real IDs.
 * Prefer explicit #id markers, tolerating older "מתכון 12" summaries when
 * the agent ignores the new presentation convention.
 */
function choicesIn(conclusion: string, observed: ReadonlyMap<number, string>) {
  const ids = new Set<number>();
  const labels = /(?:#\s*|מתכון\s*(?:מספר|מס׳|מס'|מס|:)?\s*|recipe[_ ]?id\s*[:=]?\s*)(\d+)(?!\d|[.]\d)/gi;
  let match: RegExpExecArray | null;
  while ((match = labels.exec(conclusion))) ids.add(Number(match[1]));
  // Tolerate a model that omits the hash but preserves the row separator.
  const rows = /^\s*(\d+)\s*\|/gm;
  while ((match = rows.exec(conclusion))) ids.add(Number(match[1]));
  return new Map(Array.from(observed).filter(([id]) => ids.has(id)));
}

function checkPlan(plan: MenuPlan, preferences: MenuPreferences, choices: ReadonlyMap<number, string>, reviewed?: number[][]): boolean {
  if (plan.meals.length !== preferences.meal_types.length || !/[א-ת]/.test(plan.reasoning)) return false;
  const used = new Set<number>();
  return plan.meals.every((meal, i) => {
    if (meal.meal_type !== preferences.meal_types[i]) return false;
    if (!meal.recipes.some(course => course.course_type.includes('עיקר'))) return false;
    if (reviewed && meal.recipes.length !== reviewed[i]?.length) return false;
    return meal.recipes.every((course, j) => {
      if (reviewed && reviewed[i][j] !== course.recipe_id) return false;
      if (!choices.has(course.recipe_id) || used.has(course.recipe_id)) return false;
      if (!/[א-ת]/.test(course.ai_reason) || !/[א-ת]/.test(course.course_type) || course.course_type.length > 100) return false;
      used.add(course.recipe_id);
      return true;
    });
  });
}

export async function finalizeMenuPlan(
  preferences: MenuPreferences,
  conclusion: string,
  observed: ReadonlyMap<number, string>,
  reviewed?: number[][],
  assignment = getModelFor('menu_agent'),
  deadlineMs = Date.now() + 50_000
): Promise<MenuPlan> {
  const approved = new Set(reviewed?.flat());
  const choices = reviewed
    ? new Map(Array.from(observed).filter(([id]) => approved.has(id)))
    : choicesIn(conclusion, observed);
  if (choices.size < preferences.meal_types.length || conclusion.trim() === 'NO_MATCH') {
    throw new MenuPlanFormatError('לא נמצאו מספיק מנות מתאימות. נסו לבחור פחות ארוחות או לשנות את ההעדפות.');
  }

  const prompt = buildFinalizePrompt(preferences, conclusion, choices, reviewed);
  const raw = await generatePlanJson(prompt, assignment, deadlineMs);
  let decoded: unknown;
  try {
    decoded = JSON.parse(raw);
  } catch {
    logger.error({ length: raw.length }, 'Menu plan JSON did not parse');
    throw new MenuPlanFormatError();
  }

  const plan = parseMenuPlan(decoded);
  if (!plan || !checkPlan(plan, preferences, choices, reviewed)) {
    logger.error({ length: raw.length }, 'Menu plan failed validation');
    throw new MenuPlanFormatError('לא התקבל תפריט שתואם למתכונים ולארוחות שביקשתם. נסו שוב.');
  }

  // Persist exactly the order rendered in the preview, even when the model
  // supplied duplicate or non-sequential order fields.
  plan.meals.forEach((meal, i) => {
    meal.meal_order = i + 1;
    meal.recipes.forEach((course, j) => { course.course_order = j + 1; });
  });
  return plan;
}
