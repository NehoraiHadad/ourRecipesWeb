// @vitest-environment node
/**
 * Finalization: the plan comes back through a response schema and is checked
 * before anyone can save it. A malformed answer must fail loudly here rather
 * than reach the UI — and nothing may be salvaged out of prose with a regex.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('@/lib/ai/gemini/generate', () => ({ generateJson: vi.fn() }));
vi.mock('@/lib/ai/control/runtime', () => ({
  runAttempt: vi.fn((_task, _assignment, work) => work()),
  resolvePlan: vi.fn()
}));
import { runAttempt } from '@/lib/ai/control/runtime';

vi.mock('@/lib/ai/kie', () => ({ kieGeminiJson: vi.fn() }));

import { generateJson } from '@/lib/ai/gemini/generate';
import { kieGeminiJson } from '@/lib/ai/kie';
import { finalizeMenuPlan, MenuPlanFormatError } from '@/lib/ai/menu/finalize';
import { parseMenuPlan, MENU_PLAN_SCHEMA } from '@/lib/ai/menu/schema';

const PREFERENCES = { name: 'תפריט שבת', servings: 6, meal_types: ['ארוחת ערב'] };

const primary = { provider: 'kie', model: 'proxy' } as const;
const fallback = { provider: 'gemini', model: 'direct' } as const;
const routing = { primary };
const observed = new Map([[5, 'צלי']]);

const PLAN = {
  meals: [
    {
      meal_type: 'ארוחת ערב',
      meal_order: 1,
      recipes: [
        { recipe_id: 5, course_type: 'עיקרית', course_order: 1, ai_reason: 'מנה מרכזית חגיגית' }
      ]
    }
  ],
  reasoning: 'תפריט מאוזן לשבת'
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe('finalizeMenuPlan', () => {
  it('asks KIE for JSON against the menu schema and returns the typed plan', async () => {
    vi.mocked(kieGeminiJson).mockResolvedValue(JSON.stringify(PLAN));

    const plan = await finalizeMenuPlan(PREFERENCES, 'ארוחת ערב: מתכון 5', observed, undefined, routing);

    expect(plan).toEqual(PLAN);
    expect(vi.mocked(kieGeminiJson).mock.calls[0][0].schema).toBe(MENU_PLAN_SCHEMA);
    expect(generateJson).not.toHaveBeenCalled();
  });

  it('finishes a direct chat with the same provider under the shared deadline', async () => {
    vi.mocked(generateJson).mockResolvedValue(JSON.stringify(PLAN));
    const deadlineMs = Date.now() + 10_000;
    await finalizeMenuPlan(PREFERENCES, '#5', observed, undefined, { primary: { provider: 'gemini', model: 'test' } }, deadlineMs);
    expect(generateJson).toHaveBeenCalledWith(expect.objectContaining({ model: 'test', deadlineMs }));
    expect(kieGeminiJson).not.toHaveBeenCalled();
  });

  it('falls back to direct Gemini when the KIE call fails', async () => {
    vi.mocked(kieGeminiJson).mockRejectedValue(new Error('KIE down'));
    vi.mocked(generateJson).mockResolvedValue(JSON.stringify(PLAN));

    const plan = await finalizeMenuPlan(PREFERENCES, 'ארוחת ערב: מתכון 5', observed, undefined, { primary, fallback });

    expect(plan).toEqual(PLAN);
    const direct = vi.mocked(generateJson).mock.calls[0][0];
    expect(direct.schema).toBe(MENU_PLAN_SCHEMA);
    expect(vi.mocked(kieGeminiJson).mock.calls[0][0].deadlineMs).toBeLessThan(direct.deadlineMs!);
  });

  it('counts a hallucinated ID as a failed attempt and validates the backup independently', async () => {
    vi.mocked(generateJson).mockResolvedValue(JSON.stringify(PLAN).replace('"recipe_id":5', '"recipe_id":99'));
    vi.mocked(kieGeminiJson).mockResolvedValue(JSON.stringify(PLAN));
    const plan = await finalizeMenuPlan(PREFERENCES, '#5', observed, undefined, { primary: fallback, fallback: primary });
    expect(plan).toEqual(PLAN);
    expect(vi.mocked(runAttempt).mock.calls.map(call => call[1])).toEqual([fallback, primary]);
  });

  it('uses the reviewed selection even if the summary loses IDs and refuses to drop courses', async () => {
    vi.mocked(kieGeminiJson).mockResolvedValue(JSON.stringify(PLAN));
    expect(await finalizeMenuPlan(PREFERENCES, 'צלי חגיגי', observed, [[5]], routing)).toEqual(PLAN);
    const candidates = new Map([[5, 'צלי'], [7, 'סלט']]);
    await expect(finalizeMenuPlan(PREFERENCES, 'צלי וסלט', candidates, [[5, 7]], routing))
      .rejects.toBeInstanceOf(MenuPlanFormatError);
  });

  it('rejects a guessed id or a guest count without paying for a conversion', async () => {
    await expect(finalizeMenuPlan(PREFERENCES, '5 סועדים, #11', observed, undefined, routing))
      .rejects.toBeInstanceOf(MenuPlanFormatError);
    expect(kieGeminiJson).not.toHaveBeenCalled();
  });

  it('keeps only selected candidates and preserves the preview order', async () => {
    vi.mocked(kieGeminiJson).mockResolvedValue(JSON.stringify({
      ...PLAN, meals: [{ ...PLAN.meals[0], meal_order: -1 }]
    }));
    const candidates = new Map([[5, 'צלי'], [7, 'סלט']]);
    const plan = await finalizeMenuPlan(PREFERENCES, '#5 | צלי | עיקרית | לסעודת הערב', candidates, undefined, routing);
    expect(plan).toEqual(PLAN);
    expect(vi.mocked(kieGeminiJson).mock.calls[0][0].prompt).not.toContain('סלט');
  });

  it.each([
    { ...PLAN.meals[0], meal_type: 'ארוחת בוקר' },
    { ...PLAN.meals[0], recipes: [...PLAN.meals[0].recipes, ...PLAN.meals[0].recipes] },
    { ...PLAN.meals[0], recipes: [{ ...PLAN.meals[0].recipes[0], recipe_id: 5.1 }] },
    { ...PLAN.meals[0], recipes: [{ ...PLAN.meals[0].recipes[0], recipe_id: 12 }] },
    { ...PLAN.meals[0], recipes: [{ ...PLAN.meals[0].recipes[0], ai_reason: 'generic reason' }] }
  ])('rejects meal drift, repeats and unsupported IDs or reasons (%#)', async meal => {
    vi.mocked(kieGeminiJson).mockResolvedValue(JSON.stringify({ ...PLAN, meals: [meal] }));
    await expect(finalizeMenuPlan(PREFERENCES, '#5', observed, undefined, routing)).rejects.toBeInstanceOf(MenuPlanFormatError);
  });

  it('refuses to call the model when the agent produced nothing', async () => {
    await expect(finalizeMenuPlan(PREFERENCES, '   ', observed, undefined, routing)).rejects.toBeInstanceOf(MenuPlanFormatError);
    expect(kieGeminiJson).not.toHaveBeenCalled();
    expect(generateJson).not.toHaveBeenCalled();
  });

  it('throws on an answer that is not JSON — no regex rescue', async () => {
    vi.mocked(kieGeminiJson).mockResolvedValue('הנה התפריט: { meals: ... }');

    await expect(finalizeMenuPlan(PREFERENCES, 'מתכון 5', observed, undefined, routing)).rejects.toBeInstanceOf(
      MenuPlanFormatError
    );
  });

  it('throws when the JSON parses but fails validation', async () => {
    vi.mocked(kieGeminiJson).mockResolvedValue(JSON.stringify({ meals: [], reasoning: 'ריק' }));

    await expect(finalizeMenuPlan(PREFERENCES, 'מתכון 5', observed, undefined, routing)).rejects.toBeInstanceOf(
      MenuPlanFormatError
    );
  });
});

describe('parseMenuPlan', () => {
  it('accepts the happy shape unchanged', () => {
    expect(parseMenuPlan(PLAN)).toEqual(PLAN);
  });

  it('coerces stringified integers models emit for INTEGER fields', () => {
    const plan = parseMenuPlan({
      meals: [
        {
          meal_type: 'ארוחת ערב',
          meal_order: '1',
          recipes: [
            { recipe_id: '5', course_type: 'עיקרית', course_order: '2', ai_reason: 'נימוק' }
          ]
        }
      ],
      reasoning: 'נימוק כללי'
    });

    expect(plan?.meals[0].meal_order).toBe(1);
    expect(plan?.meals[0].recipes[0]).toMatchObject({ recipe_id: 5, course_order: 2 });
  });

  it('rejects a recipe with no ai_reason — the field the save route persists', () => {
    expect(
      parseMenuPlan({
        meals: [
          {
            meal_type: 'ארוחת ערב',
            meal_order: 1,
            recipes: [{ recipe_id: 5, course_type: 'עיקרית', course_order: 1 }]
          }
        ],
        reasoning: 'נימוק'
      })
    ).toBeNull();
  });

  it('rejects a non-numeric recipe id and a meal with no recipes', () => {
    const badId = {
      meals: [
        {
          meal_type: 'ערב',
          meal_order: 1,
          recipes: [{ recipe_id: 'חמש', course_type: 'עיקרית', course_order: 1, ai_reason: 'x' }]
        }
      ],
      reasoning: 'נימוק'
    };
    expect(parseMenuPlan(badId)).toBeNull();
    expect(parseMenuPlan({ meals: [{ meal_type: 'ערב', meal_order: 1, recipes: [] }] })).toBeNull();
    expect(parseMenuPlan('not an object')).toBeNull();
  });
});
