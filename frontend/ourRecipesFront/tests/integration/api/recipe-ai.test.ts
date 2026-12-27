// @vitest-environment node
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { createMockRequest } from '@tests/helpers/api-test-helpers';
import { POST as suggest } from '@/app/api/recipes/suggest/route';
import { POST as refine } from '@/app/api/recipes/refine/route';
import { POST as reformat } from '@/app/api/recipes/reformat/route';
import { resetGeminiClientForTests } from '@/lib/ai/gemini/client';

const recipe = {
  title: 'סלט גזר', categories: ['סלטים'], difficulty: 'קל', preparation_time: 10,
  ingredients: ['2 גזרים', '1/2 כפית מלח'], instructions: ['מגררים את הגזרים', 'מוסיפים מלח ומערבבים'], tips: []
};
const request = (body: object) => createMockRequest('http://localhost/api/recipes', { method: 'POST', body });
const network = vi.mocked(fetch);
function kie(output: object) {
  return Response.json({ output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(output) }] }] });
}

beforeEach(() => {
  network.mockReset();
  vi.stubEnv('KIE_API_KEY', 'test-key');
  vi.stubEnv('GOOGLE_API_KEY', '');
  vi.stubEnv('GEMINI_API_KEY', '');
  for (const task of ['SUGGEST', 'REFINE', 'REFORMAT']) vi.stubEnv('AI_MODEL_' + task, '');
});
afterEach(() => {
  vi.unstubAllEnvs();
  resetGeminiClientForTests();
});

describe('recipe creation and editing through the provider clients', () => {
  it('returns a parsed preview, carries the original into refinement and reformats without losing fractions', async () => {
    network.mockResolvedValueOnce(kie(recipe)).mockResolvedValueOnce(kie({
      ...recipe, ingredients: ['4 גזרים', '1 כפית מלח']
    })).mockResolvedValueOnce(kie(recipe));
    const first = await suggest(request({ ingredients: 'גזר', quickPrep: true }));
    expect(first.status).toBe(200);
    const { data } = await first.json();
    expect(data.recipe).toMatchObject({ title: recipe.title, is_parsed: true, preparation_time: 10 });
    expect(data.message).toContain('1/2 כפית מלח');
    const edited = await refine(request({ recipeText: data.message, refinementRequest: 'הכפילו כמויות' }));
    expect(edited.status).toBe(200);
    const input = JSON.parse(String(network.mock.calls[1][1]?.body)).input;
    expect(input).toContain('הכפילו כמויות');
    expect(input).toContain('1/2 כפית מלח');
    expect((await edited.json()).data.message).toContain('4 גזרים');
    const formatted = await reformat(request({ text: data.message }));
    expect((await formatted.json()).data.message).toEqual(data.message);
    expect(network).toHaveBeenCalledTimes(3);
  });

  it.each([{ instructions: [] }, { preparation_time: 45 }])(
    'recovers an invalid quick meal via the Gemini SDK with mocked HTTP (%#)', async invalid => {
      vi.stubEnv('GOOGLE_API_KEY', 'test-google');
      network.mockResolvedValueOnce(kie({ ...recipe, ...invalid })).mockResolvedValueOnce(Response.json({
        candidates: [{ content: { role: 'model', parts: [{ text: JSON.stringify(recipe) }] }, finishReason: 'STOP' }]
      }));
      const response = await suggest(request({ ingredients: 'גזר', quickPrep: true }));
      expect(response.status).toBe(200);
      expect((await response.json()).data.recipe.title).toBe(recipe.title);
      expect(network).toHaveBeenCalledTimes(2);
      expect(String(network.mock.calls[1][0])).toContain('generativelanguage.googleapis.com');
    });

  it.each([[401, 503], [429, 429], [504, 504]])('sanitizes provider status %i without a configured fallback', async (status, expected) => {
    network.mockResolvedValueOnce(Response.json({ message: 'private key and recipe', code: status }, { status }));
    const response = await reformat(request({ text: 'מתכון פרטי' }));
    expect(response.status).toBe(expected);
    const { error } = await response.json();
    expect(error.statusCode).toBe(expected);
    expect(error.message).toMatch(/[א-ת]/);
    expect(error.message).not.toContain('private');
    expect(network).toHaveBeenCalledTimes(1);
  });

  it('distinguishes missing credentials from an expired user session', async () => {
    vi.stubEnv('KIE_API_KEY', '  ');
    const response = await suggest(request({}));
    expect(response.status).toBe(503);
    expect((await response.json()).error.message).toContain('מנהל האתר');
    expect(network).not.toHaveBeenCalled();
  });

  it('rejects empty edits before sending recipe content to a provider', async () => {
    expect((await refine(request({ recipeText: 'מרק', refinementRequest: '  ' }))).status).toBe(400);
    expect(network).not.toHaveBeenCalled();
  });
});
