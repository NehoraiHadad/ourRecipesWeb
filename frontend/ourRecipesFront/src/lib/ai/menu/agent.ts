/**
 * The menu agent's tool-use loop.
 *
 * Two fixes over the pre-rewrite loop: every `functionCall` in a turn is
 * executed (the old code took `functionCalls[0]` and silently dropped the
 * rest, so a model that searched for three courses at once got one answer and
 * hallucinated the others), and each model turn goes through `withRetry`, so a
 * single 503 no longer kills a 60-second planning session.
 *
 * Per-request config does NOT inherit from the chat-level config in
 * `@google/genai` — the tools have to be re-sent on every turn, which is why
 * `config` is threaded through instead of being set once at `create`.
 */
import type {
  FunctionCall,
  GenerateContentConfig,
  GenerateContentResponse,
  Part,
  PartListUnion
} from '@google/genai';
import { z } from 'zod';
import { logger } from '@/lib/logger';
import { observeGemini } from '@/lib/ai/gemini/observe';
import { getGeminiVia } from '@/lib/ai/gemini/client';
import { ApiError, BadGatewayError } from '@/lib/utils/api-errors';
import { assertGeminiComplete } from '@/lib/ai/gemini/completion';
import { runAttempt } from '@/lib/ai/control/runtime';
import type { ModelPlan } from '@/lib/ai/control/types';
import type { AiModelAssignment } from '@/lib/ai/models';
import { withRetry } from '@/lib/ai/gemini/retry';
import { MENU_TOOL_DECLARATIONS } from './declarations';
import { conflictsWithDiet } from './dietary';
import { buildKickoff, buildSystemPrompt } from './prompt';
import { executeMenuTool } from './tools';
import type { MenuPreferences } from './types';

export const MAX_AGENT_ITERATIONS = 12;

const WRAP_UP =
  'הגעת למגבלת הצעדים. סכם עכשיו בטקסט את התפריט הטוב ביותר שהרכבת עד כה, בלי לקרוא לכלים נוספים.';

/**
 * Agent turns carry the whole planning conversation, so they legitimately run
 * past the default 45s per-attempt budget under load (prod 2026-08-25: turns
 * aborted at 45s, were retried from scratch, and blew the session). The
 * route's maxDuration=300 leaves room for a longer attempt.
 */
const TURN_TIMEOUT_MS = 75_000;

export interface MenuAgentResult {
  /** The model's free-text conclusion; `finalize` turns it into a typed plan. */
  conclusion: string;
  iterations: number;
  assignment: AiModelAssignment;
  /** Per-session evidence. A review call or a guessed id is not a recipe lookup. */
  candidates: Map<number, string>;
  reviewed?: number[][];
}

const reviewedMeals = z.array(z.object({
  meal_type: z.string().trim(),
  recipes: z.array(z.object({ recipe_id: z.number().int().positive() })).min(1)
}));

function buildConfig(): GenerateContentConfig {
  return {
    systemInstruction: buildSystemPrompt(),
    tools: [{ functionDeclarations: MENU_TOOL_DECLARATIONS }]
  };
}

function createTurn(assignment: AiModelAssignment, config: GenerateContentConfig, deadlineMs: number) {
  const { model, provider } = assignment;
  const chat = getGeminiVia(provider).chats.create({ model, config });
  return (message: PartListUnion, settings: GenerateContentConfig, turnDeadline = deadlineMs) =>
    observeGemini('menu-turn', model, () => withRetry(
      async (signal) => {
        const response = await chat.sendMessage({ message, config: { ...settings, abortSignal: signal } });
        assertGeminiComplete(response);
        // The SDK omits empty turns (including their input) from curated
        // history. Resend the same tool responses without rerunning the tools.
        if (!response.functionCalls?.length && !response.text?.trim()) {
          throw Object.assign(new Error('Empty menu turn'), { status: 502 });
        }
        return response;
      },
      { timeoutMs: TURN_TIMEOUT_MS, deadlineMs: turnDeadline }
    ), provider);
}

async function runCall(call: FunctionCall): Promise<Part> {
  const name = call.name ?? '';
  try {
    const response = await executeMenuTool(name, call.args ?? {});
    return { functionResponse: { id: call.id, name, response } };
  } catch {
    // Hand the failure to the model rather than aborting the session: it can
    // retry with different arguments or pick another candidate.
    logger.error({ tool: name }, 'Menu agent tool failed');
    return {
      functionResponse: {
        id: call.id,
        name,
        response: { error: 'הכלי נכשל. נסה שוב עם פרמטרים אחרים.' }
      }
    };
  }
}

export async function runMenuAgent(
  preferences: MenuPreferences, { primary, fallback }: ModelPlan, deadlineMs = Date.now() + 170_000
): Promise<MenuAgentResult> {
  const config = buildConfig();
  const kickoff = buildKickoff(preferences);
  let started = false;
  const attempt = (assignment: AiModelAssignment, firstDeadline: number) =>
    runAttempt('menu_agent', assignment, async () => {
      const turn = createTurn(assignment, config, deadlineMs);
      const response = await turn(kickoff, config, firstDeadline);
      // A chat endpoint may silently ignore tool declarations. A first-turn
      // menu cannot be grounded in the family's recipes without a lookup.
      if (!response.functionCalls?.length && response.text?.trim() !== 'NO_MATCH') {
        throw BadGatewayError('לא התקבל חיפוש במאגר המתכונים. נסו שוב.');
      }
      started = true;
      return continueChat(preferences, assignment, config, turn, response);
    });

  try {
    // Leave at least half of the planning window to restart a stalled kickoff.
    const firstDeadline = fallback ? Math.floor((Date.now() + deadlineMs) / 2) : deadlineMs;
    return await attempt(primary, firstDeadline);
  } catch (error) {
    // Do not restart a populated chat or replay database tools on another provider.
    if (started || !fallback || Date.now() >= deadlineMs || (error instanceof ApiError && error.statusCode === 422)) throw error;
    logger.warn('Menu kickoff failed, starting a new chat with the fallback model');
    return attempt(fallback, deadlineMs);
  }
}

async function continueChat(
  preferences: MenuPreferences, assignment: AiModelAssignment, config: GenerateContentConfig,
  turn: ReturnType<typeof createTurn>, response: GenerateContentResponse
): Promise<MenuAgentResult> {
  const candidates = new Map<number, string>();
  let reviewed: number[][] | undefined;
  for (let iteration = 1; ; iteration++) {
    const calls = response.functionCalls ?? [];
    if (calls.length === 0) {
      const conclusion = response.text?.trim() ?? '';
      logger.info({ iterations: iteration - 1 }, 'Menu agent finished planning');
      return { assignment, candidates, reviewed, conclusion, iterations: iteration - 1 };
    }

    logger.debug(
      { iteration, tools: calls.map((call) => call.name) },
      'Menu agent tool turn'
    );

    const parts = await Promise.all(calls.map(runCall));
    for (const part of parts) {
      const tool = part.functionResponse;
      if (!tool || !['search_recipes', 'get_recipes_details'].includes(tool.name ?? '')) continue;
      const result = tool.response;
      if (!result || !Array.isArray(result.recipes)) continue;
      result.recipes = result.recipes.filter(recipe => {
        if (conflictsWithDiet(recipe.categories, preferences.dietary_type)) return false;
        candidates.set(recipe.id, recipe.title);
        return true;
      });
    }
    // Keep the approved IDs even if the model omits them from its summary.
    parts.forEach((part, i) => {
      const tool = part.functionResponse;
      if (tool?.name !== 'review_menu_draft') return;
      reviewed = undefined;
      if (!tool.response?.ok) return;
      const draft = reviewedMeals.safeParse(calls[i].args?.meals);
      if (!draft.success || draft.data.length !== preferences.meal_types.length ||
          draft.data.some((meal, index) => meal.meal_type !== preferences.meal_types[index] ||
            meal.recipes.some(recipe => !candidates.has(recipe.recipe_id)))) {
        tool.response = { ok: false, issues: ['יש לכלול את כל הארוחות לפי הסדר ורק מתכונים שהתקבלו בכלים ומתאימים לסוג התפריט.'] };
        return;
      }
      reviewed = draft.data.map(meal => meal.recipes.map(recipe => recipe.recipe_id));
    });
    // Gemini requires a functionResponse for every pending call. Withhold
    // tools on the last response itself so there is never a dangling call.
    if (iteration === MAX_AGENT_ITERATIONS) {
      logger.warn({ iteration }, 'Menu agent hit the iteration cap');
      const summary = await turn(parts, { systemInstruction: buildSystemPrompt() + '\n' + WRAP_UP });
      return { assignment, candidates, reviewed, conclusion: summary.text ?? '', iterations: iteration };
    }
    response = await turn(parts, config);
  }
}
