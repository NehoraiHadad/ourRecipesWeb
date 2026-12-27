/**
 * Recipe writing uses KIE's GPT Responses proxy. Step optimization and
 * menu planning use KIE's Gemini surface (dashed model names). Configure
 * a Google key to allow recovery through direct Gemini.
 *
 * AI_MODEL_<TASK> accepts provider:model. Bare overrides select Gemini.
 * AI_MODEL_GEMINI_FALLBACK is always a direct Google model name.
 */

export type AiTask = 'reformat' | 'suggest' | 'refine' | 'optimize_steps' | 'menu_agent';
export type AiProvider = 'gemini' | 'kie';

export interface AiModelAssignment {
  provider: AiProvider;
  model: string;
}

/** Direct-Gemini fallback model used whenever a KIE call fails. */
export const GEMINI_TEXT_FALLBACK_MODEL = process.env.AI_MODEL_GEMINI_FALLBACK?.trim() || 'gemini-3.8-flash';

const DEFAULT_MODELS: Record<AiTask, AiModelAssignment> = {
  reformat: { provider: 'kie', model: 'gpt-5-6-luna' },
  suggest: { provider: 'kie', model: 'gpt-5-6-luna' },
  refine: { provider: 'kie', model: 'gpt-5-6-luna' },
  optimize_steps: { provider: 'kie', model: 'gemini-3-8-flash' },
  menu_agent: { provider: 'kie', model: 'gemini-3-8-flash' }
};

/** `provider:model` (hybrid config) or a bare model id (pre-hybrid back-compat, implies Gemini). */
function parseOverride(raw: string): AiModelAssignment {
  const separator = raw.indexOf(':');
  if (separator === -1) {
    return { provider: 'gemini', model: raw };
  }

  const provider = raw.slice(0, separator).trim();
  const model = raw.slice(separator + 1).trim();
  if (provider === 'gemini' || provider === 'kie') {
    return { provider, model };
  }

  // Unrecognized prefix: treat the whole value as a literal Gemini model id
  // rather than silently dropping part of it.
  return { provider: 'gemini', model: raw };
}

export function getModelFor(task: AiTask): AiModelAssignment {
  const override = process.env[`AI_MODEL_${task.toUpperCase()}`]?.trim();
  return override ? parseOverride(override) : DEFAULT_MODELS[task];
}
