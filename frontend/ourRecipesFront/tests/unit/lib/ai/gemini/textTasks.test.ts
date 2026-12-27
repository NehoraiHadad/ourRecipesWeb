/**
 * @vitest-environment node
 *
 * Routing coverage for the JSON-first setup: the recipe tasks default to KIE
 * GPT-5.6 Luna with a strict json_schema, fall back to direct Gemini on any
 * KIE failure, and always return the canonical channel text derived from the
 * model's JSON; optimize_steps rides the same generator through KIE's native
 * Gemini proxy.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.mock('@/lib/ai/control/store', () => ({ readSettings: vi.fn(), recordAttempt: vi.fn() }));
vi.mock('@/lib/ai/kie', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/ai/kie')>()),
  kieChatText: vi.fn(),
  kieGeminiJson: vi.fn()
}));
vi.mock('@/lib/ai/gemini/generate', () => ({ generateText: vi.fn(), generateJson: vi.fn() }));

import { readSettings, recordAttempt } from '@/lib/ai/control/store';
import { withTrial } from '@/lib/ai/control/runtime';
import { contentBlocked } from '@/lib/ai/gemini/completion';
import { kieChatText, kieGeminiJson } from '@/lib/ai/kie';
import { generateJson } from '@/lib/ai/gemini/generate';
import { GEMINI_TEXT_FALLBACK_MODEL } from '@/lib/ai/models';
import { reformatRecipe, generateRecipeSuggestion, refineRecipe, optimizeRecipeSteps } from '@/lib/ai/gemini/textTasks';

const kieChatTextMock = vi.mocked(kieChatText);
const kieGeminiJsonMock = vi.mocked(kieGeminiJson);
const generateJsonMock = vi.mocked(generateJson);

const RECIPE_JSON = JSON.stringify({
  title: 'עוגת שוקולד',
  categories: ['קינוחים'],
  preparation_time: 45,
  difficulty: 'קל',
  ingredients: ['2 כוסות קמח', '3 ביצים'],
  instructions: ['לערבב הכל', 'לאפות 40 דקות'],
  tips: []
});

const EXPECTED_TEXT = [
  'כותרת: עוגת שוקולד',
  'קטגוריות: קינוחים',
  'זמן הכנה: 45 דקות',
  'רמת קושי: קל',
  'רשימת מצרכים:',
  '- 2 כוסות קמח',
  '- 3 ביצים',
  'הוראות הכנה:',
  '1. לערבב הכל',
  '2. לאפות 40 דקות'
].join('\n');

const ENV_KEYS = ['AI_MODEL_REFORMAT', 'AI_MODEL_SUGGEST', 'AI_MODEL_REFINE', 'AI_MODEL_OPTIMIZE_STEPS'];

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(readSettings).mockResolvedValue({ version: 0, overrides: {}, prices: {} });
  vi.stubEnv('KIE_API_KEY', 'test');
  vi.stubEnv('GOOGLE_API_KEY', undefined);
  vi.stubEnv('GEMINI_API_KEY', undefined);
  for (const key of ENV_KEYS) delete process.env[key];
});

afterEach(() => {
  vi.unstubAllEnvs();
  for (const key of ENV_KEYS) delete process.env[key];
});

describe('routing and validation in the control runtime', () => {
  it('recovers through GPT after invalid direct Gemini output and records both outcomes', async () => {
    const primary = 'gemini:gemini-3.8-flash';
    const fallback = 'kie:gpt-5-6-luna';
    vi.mocked(readSettings).mockResolvedValue({
      version: 1, overrides: { reformat: { primary, fallback } }, prices: {}
    });
    generateJsonMock.mockResolvedValue('{"title":"partial"}');
    kieChatTextMock.mockResolvedValue(RECIPE_JSON);
    await expect(reformatRecipe('מקור פרטי')).resolves.toBe(EXPECTED_TEXT);
    const google = generateJsonMock.mock.calls[0][0];
    const gpt = kieChatTextMock.mock.calls[0][0];
    expect(google.config?.systemInstruction).toEqual(gpt.instructions);
    expect(gpt.instructions).not.toContain('מקור פרטי');
    expect(JSON.parse(gpt.input)).toEqual({ recipe: 'מקור פרטי' });
    expect(google.prompt).toContain(gpt.input);
    expect(recordAttempt).toHaveBeenNthCalledWith(1, 'reformat', primary, false, false, expect.any(Number));
    expect(recordAttempt).toHaveBeenNthCalledWith(2, 'reformat', fallback, false, true, expect.any(Number));
  });

  it('can retry on a different model within KIE', async () => {
    vi.mocked(readSettings).mockResolvedValue({
      version: 1, prices: {}, overrides: { suggest: { primary: 'kie:gpt-5-6-luna', fallback: 'kie:gemini-3-8-flash' } }
    });
    kieChatTextMock.mockRejectedValue(new Error('upstream failure'));
    kieGeminiJsonMock.mockResolvedValue(RECIPE_JSON);
    await expect(generateRecipeSuggestion({})).resolves.toBe(EXPECTED_TEXT);
    expect(kieGeminiJsonMock.mock.calls[0][0].prompt).toContain('צרו מתכון');
    expect(generateJsonMock).not.toHaveBeenCalled();
  });

  it('does not re-submit blocked content to another provider', async () => {
    vi.stubEnv('GOOGLE_API_KEY', 'test');
    kieChatTextMock.mockRejectedValue(contentBlocked());
    await expect(reformatRecipe('recipe')).rejects.toMatchObject({ statusCode: 422 });
    expect(generateJsonMock).not.toHaveBeenCalled();
    expect(recordAttempt).toHaveBeenCalledTimes(1);
  });

  it('keeps comparison failures separate from simultaneous live requests', async () => {
    vi.stubEnv('GOOGLE_API_KEY', 'test');
    kieGeminiJsonMock.mockResolvedValue('not valid');
    kieChatTextMock.mockResolvedValue(RECIPE_JSON);
    const trial = withTrial({ provider: 'kie', model: 'gemini-3-8-flash' }, () => reformatRecipe('trial'));
    const live = reformatRecipe('live');
    await expect(trial).rejects.toMatchObject({ statusCode: 502 });
    await expect(live).resolves.toBe(EXPECTED_TEXT);
    expect(generateJsonMock).not.toHaveBeenCalled();
    expect(recordAttempt).toHaveBeenCalledWith('reformat', 'kie:gemini-3-8-flash', true, false, expect.any(Number));
    expect(recordAttempt).toHaveBeenCalledWith('reformat', 'kie:gpt-5-6-luna', false, true, expect.any(Number));
  });
});

describe('reformatRecipe', () => {
  it('recovers malformed recipe JSON within a single budget', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'test');
    kieChatTextMock.mockResolvedValue('{"title":');
    generateJsonMock.mockResolvedValue(RECIPE_JSON);
    const start = Date.now();
    await expect(reformatRecipe('raw')).resolves.toBe(EXPECTED_TEXT);
    const primaryDeadline = kieChatTextMock.mock.calls[0][0].deadlineMs!;
    expect(primaryDeadline).toBeGreaterThanOrEqual(start + 25_000);
    expect(generateJsonMock.mock.calls[0][0].deadlineMs).toBe(primaryDeadline + 25_000);
  });

  it('preserves the primary failure when no Google key is configured', async () => {
    const error = Object.assign(new Error('rate limit'), { code: 429 });
    kieChatTextMock.mockRejectedValue(error);
    await expect(reformatRecipe('raw')).rejects.toBe(error);
    expect(generateJsonMock).not.toHaveBeenCalled();
  });

  it('does not send Gemini 3 thinking settings to an older model', async () => {
    process.env.AI_MODEL_REFORMAT = ' gemini:gemini-2.5-flash ';
    generateJsonMock.mockResolvedValue(RECIPE_JSON);
    await reformatRecipe('raw');
    expect(generateJsonMock.mock.calls[0][0].config?.thinkingConfig).toBeUndefined();
  });

  it('asks KIE Luna for strict JSON by default and returns the canonical channel text', async () => {
    kieChatTextMock.mockResolvedValue(RECIPE_JSON);

    const result = await reformatRecipe('raw recipe text');

    expect(result).toBe(EXPECTED_TEXT);
    expect(kieChatTextMock).toHaveBeenCalledWith(
      expect.objectContaining({
        model: 'gpt-5-6-luna',
        instructions: expect.any(String),
        input: expect.stringContaining('raw recipe text'),
        schema: expect.objectContaining({ type: 'object', additionalProperties: false })
      })
    );
    expect(generateJsonMock).not.toHaveBeenCalled();
  });

  it('falls back to direct Gemini structured output when the KIE call fails', async () => {
    vi.stubEnv('GOOGLE_API_KEY', 'test');
    kieChatTextMock.mockRejectedValue(new Error('KIE down'));
    generateJsonMock.mockResolvedValue(RECIPE_JSON);

    const result = await reformatRecipe('raw recipe text');

    expect(result).toBe(EXPECTED_TEXT);
    expect(generateJsonMock).toHaveBeenCalledWith(
      expect.objectContaining({
        model: GEMINI_TEXT_FALLBACK_MODEL,
        schema: expect.any(Object),
        config: expect.objectContaining({ thinkingConfig: expect.anything() })
      })
    );
  });

  it('goes straight to Gemini when the task is overridden to the gemini provider', async () => {
    process.env.AI_MODEL_REFORMAT = 'gemini:gemini-3.7-flash';
    generateJsonMock.mockResolvedValue(RECIPE_JSON);

    const result = await reformatRecipe('raw recipe text');

    expect(result).toBe(EXPECTED_TEXT);
    expect(kieChatTextMock).not.toHaveBeenCalled();
    expect(generateJsonMock).toHaveBeenCalledWith(expect.objectContaining({ model: 'gemini-3.7-flash' }));
  });

  it('routes a kie gemini-family override through the native Gemini proxy', async () => {
    process.env.AI_MODEL_REFORMAT = 'kie:gemini-3-7-flash';
    kieGeminiJsonMock.mockResolvedValue(RECIPE_JSON);

    const result = await reformatRecipe('raw recipe text');

    expect(result).toBe(EXPECTED_TEXT);
    expect(kieChatTextMock).not.toHaveBeenCalled();
    expect(kieGeminiJsonMock).toHaveBeenCalledWith(
      expect.objectContaining({ model: 'gemini-3-7-flash', schema: expect.any(Object) })
    );
  });

  it('throws when the model returns JSON missing the essentials', async () => {
    kieChatTextMock.mockResolvedValue(JSON.stringify({ title: 'עוגה', ingredients: [], instructions: [] }));

    await expect(reformatRecipe('raw recipe text')).rejects.toMatchObject({ statusCode: 502 });
  });
});

describe('generateRecipeSuggestion', () => {
  const params = { ingredients: 'עגבניות', mealType: ['ארוחת ערב'] };

  it('routes through KIE Luna by default and derives the channel text', async () => {
    kieChatTextMock.mockResolvedValue(RECIPE_JSON);

    const result = await generateRecipeSuggestion(params);

    expect(result).toBe(EXPECTED_TEXT);
    expect(kieChatTextMock).toHaveBeenCalledWith(expect.objectContaining({ model: 'gpt-5-6-luna' }));
    expect(generateJsonMock).not.toHaveBeenCalled();
  });

  it('falls back to Gemini on a KIE failure', async () => {
    vi.stubEnv('GOOGLE_API_KEY', 'test');
    kieChatTextMock.mockRejectedValue(new Error('timeout'));
    generateJsonMock.mockResolvedValue(RECIPE_JSON);

    const result = await generateRecipeSuggestion(params);

    expect(result).toBe(EXPECTED_TEXT);
    expect(generateJsonMock).toHaveBeenCalledWith(expect.objectContaining({ model: GEMINI_TEXT_FALLBACK_MODEL }));
  });
});

describe('refineRecipe', () => {
  it('routes through KIE Luna by default and derives the channel text', async () => {
    kieChatTextMock.mockResolvedValue(RECIPE_JSON);

    const result = await refineRecipe('recipe text', 'תוסיף פחות סוכר');

    expect(result).toBe(EXPECTED_TEXT);
    expect(kieChatTextMock).toHaveBeenCalledWith(
      expect.objectContaining({ model: 'gpt-5-6-luna', input: expect.stringContaining('תוסיף פחות סוכר') })
    );
  });

  it('falls back to Gemini on a KIE failure', async () => {
    vi.stubEnv('GOOGLE_API_KEY', 'test');
    kieChatTextMock.mockRejectedValue(new Error('empty output'));
    generateJsonMock.mockResolvedValue(RECIPE_JSON);

    const result = await refineRecipe('recipe text', 'תוסיף פחות סוכר');

    expect(result).toBe(EXPECTED_TEXT);
    expect(generateJsonMock).toHaveBeenCalledWith(expect.objectContaining({ model: GEMINI_TEXT_FALLBACK_MODEL }));
  });
});

describe('optimizeRecipeSteps', () => {
  const plan = {
    optimized_steps: [{ step_group: 'הכנה', parallel_steps: [
      { description: 'לערבב', estimated_time: '5', dependencies: [] }
    ] }],
    prep_ahead_steps: [],
    total_sequential_time: '5', total_optimized_time: '5', time_saved: '0'
  };
  it('recovers a non-conforming JSON plan before returning it', async () => {
    vi.stubEnv('GOOGLE_API_KEY', 'test');
    kieGeminiJsonMock.mockResolvedValue('{"optimized_steps":[]}');
    generateJsonMock.mockResolvedValue(JSON.stringify(plan));
    await expect(optimizeRecipeSteps('recipe')).resolves.toEqual(plan);
  });

  it('routes through the KIE Gemini proxy by default, never direct Gemini on success', async () => {
    kieGeminiJsonMock.mockResolvedValue(JSON.stringify(plan));

    const result = await optimizeRecipeSteps('recipe text');

    expect(result).toEqual(plan);
    expect(kieGeminiJsonMock).toHaveBeenCalledWith(
      expect.objectContaining({ model: 'gemini-3-8-flash', prompt: expect.any(String), schema: expect.any(Object) })
    );
    expect(generateJsonMock).not.toHaveBeenCalled();
  });

  it('falls back to direct Gemini with low thinking when the KIE call fails', async () => {
    vi.stubEnv('GOOGLE_API_KEY', 'test');
    kieGeminiJsonMock.mockRejectedValue(new Error('KIE down'));
    generateJsonMock.mockResolvedValue(JSON.stringify(plan));

    const result = await optimizeRecipeSteps('recipe text');

    expect(result).toEqual(plan);
    expect(generateJsonMock).toHaveBeenCalledWith(
      expect.objectContaining({
        model: GEMINI_TEXT_FALLBACK_MODEL,
        config: expect.objectContaining({ thinkingConfig: expect.anything() })
      })
    );
  });

  it('goes straight to direct Gemini when overridden to the gemini provider', async () => {
    process.env.AI_MODEL_OPTIMIZE_STEPS = 'gemini:gemini-3.7-flash';
    generateJsonMock.mockResolvedValue(JSON.stringify(plan));

    await optimizeRecipeSteps('recipe text');

    expect(kieGeminiJsonMock).not.toHaveBeenCalled();
    expect(generateJsonMock).toHaveBeenCalledWith(expect.objectContaining({ model: 'gemini-3.7-flash' }));
  });

  it('returns null for a non-JSON response', async () => {
    kieGeminiJsonMock.mockResolvedValue('not json');

    expect(await optimizeRecipeSteps('recipe text')).toBeNull();
  });
});

describe('Recipe output quality', () => {
  it('does not return a 45-minute recipe for a quick meal', async () => {
    kieChatTextMock.mockResolvedValue(RECIPE_JSON);
    await expect(generateRecipeSuggestion({ quickPrep: true })).rejects.toMatchObject({ statusCode: 502 });
  });

  it('accepts exactly 30 minutes for quick prep', async () => {
    kieChatTextMock.mockResolvedValue(RECIPE_JSON.replace('"preparation_time":45','"preparation_time":30'));
    await expect(generateRecipeSuggestion({ quickPrep: true })).resolves.toContain('זמן הכנה: 30 דקות');
  });

  it.each([
    { preparation_time: 0 }, { preparation_time: 1441 }, { preparation_time: 1.5 },
    { ingredients: ['ביצה', null] }, { instructions: ['1.'] }, { instructions: ['Mix well'] },
    { difficulty: 'constructor' }, { categories: [] }, { categories: ['מתוק', null] }, { tips: [42] }
  ])('rejects incomplete or invalid channel text %o', async fields => {
    kieChatTextMock.mockResolvedValue(JSON.stringify({ ...JSON.parse(RECIPE_JSON), ...fields }));
    await expect(reformatRecipe('מקור')).rejects.toMatchObject({ statusCode: 502 });
  });
});
