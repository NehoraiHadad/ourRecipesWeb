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
  Chat,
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
import { getModelFor } from '@/lib/ai/models';
import { withRetry } from '@/lib/ai/gemini/retry';
import { MENU_TOOL_DECLARATIONS } from './declarations';
import { conflictsWithDiet } from './dietary';
import { buildKickoff, buildSystemPrompt } from './prompt';
import { executeMenuTool } from './tools';
import type { MenuPreferences } from './types';

export const MAX_AGENT_ITERATIONS = 12;

const WRAP_UP =
  'הגעת למגבלת הצעדים. סכם עכשיו בטקסט את התפריט הטוב ביותר שהרכבת עד כה, בלי לקרוא לכלים נוספים.';

const EMPTY_TURN_NUDGE =
  'התשובה הקודמת הגיעה ריקה. סכם עכשיו בטקסט את התפריט שהרכבת, בלי לקרוא לכלים נוספים.';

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

function send(
  chat: Chat,
  message: PartListUnion,
  config: GenerateContentConfig
): Promise<GenerateContentResponse> {
  return withRetry(
    (signal) => chat.sendMessage({ message, config: { ...config, abortSignal: signal } }),
    { timeoutMs: TURN_TIMEOUT_MS }
  );
}

async function runCall(call: FunctionCall): Promise<Part> {
  const name = call.name ?? '';
  try {
    const response = await executeMenuTool(name, call.args ?? {});
    return { functionResponse: { id: call.id, name, response } };
  } catch (error) {
    // Hand the failure to the model rather than aborting the session: it can
    // retry with different arguments or pick another candidate.
    logger.error({ tool: name, error }, 'Menu agent tool failed');
    return {
      functionResponse: {
        id: call.id,
        name,
        response: { error: 'הכלי נכשל. נסה שוב עם פרמטרים אחרים.' }
      }
    };
  }
}

export async function runMenuAgent(preferences: MenuPreferences): Promise<MenuAgentResult> {
  const config = buildConfig();
  const candidates = new Map<number, string>();
  let reviewed: number[][] | undefined;
  const assignment = getModelFor('menu_agent');
  const chat = getGeminiVia(assignment.provider).chats.create({ model: assignment.model, config });

  const turn = (message: PartListUnion, settings: GenerateContentConfig) =>
    observeGemini('menu-turn', assignment.model, () => send(chat, message, settings), assignment.provider);
  let response = await turn(buildKickoff(preferences), config);

  for (let iteration = 1; iteration <= MAX_AGENT_ITERATIONS; iteration++) {
    const calls = response.functionCalls ?? [];
    if (calls.length === 0) {
      const conclusion = response.text?.trim() ?? '';
      if (conclusion) {
        logger.info({ iterations: iteration - 1 }, 'Menu agent finished planning');
        return { candidates, reviewed, conclusion, iterations: iteration - 1 };
      }
      // The KIE proxy occasionally answers a turn with no candidates at all
      // (HTTP 200, empty body) under load; ending the session here would fail
      // finalize with an empty plan, so nudge once for the summary instead.
      logger.warn({ iteration }, 'Menu agent got an empty model turn, nudging for a summary');
      const nudged = await turn(EMPTY_TURN_NUDGE, { systemInstruction: config.systemInstruction });
      return { candidates, reviewed, conclusion: nudged.text ?? '', iterations: iteration - 1 };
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
    response = await turn(parts, config);
  }

  logger.warn({ maxIterations: MAX_AGENT_ITERATIONS }, 'Menu agent hit the iteration cap');
  // The capped turn may still be mid-tool-call, so ask for a summary with the
  // tools withheld instead of finalizing whatever half-turn we are holding.
  const wrapUp = await turn(WRAP_UP, { systemInstruction: config.systemInstruction });
  return { candidates, reviewed, conclusion: wrapUp.text ?? response.text ?? '', iterations: MAX_AGENT_ITERATIONS };
}
