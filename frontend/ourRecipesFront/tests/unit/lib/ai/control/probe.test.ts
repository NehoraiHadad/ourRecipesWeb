// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { probeModel } from '@/lib/ai/control/probe';
import { readSettings, recordAttempt } from '@/lib/ai/control/store';
import { generateJson } from '@/lib/ai/gemini/generate';
import { kieChatText, kieGeminiJson, createTask, pollTaskResult } from '@/lib/ai/kie';
import { infographicViaGemini } from '@/lib/ai/infographicTask';

const { sendMessage, generateContent } = vi.hoisted(() => ({ sendMessage: vi.fn(), generateContent: vi.fn() }));
vi.mock('@/lib/ai/control/store', () => ({ readSettings: vi.fn(), recordAttempt: vi.fn() }));
vi.mock('@/lib/ai/gemini/client', () => ({
  getGemini: () => ({ models: { generateContent } }),
  getGeminiVia: () => ({ chats: { create: () => ({ sendMessage }) } })
}));
vi.mock('@/lib/ai/gemini/generate', () => ({ generateJson: vi.fn() }));
vi.mock('@/lib/ai/kie', async importOriginal => ({
  ...await importOriginal<typeof import('@/lib/ai/kie')>(),
  kieChatText: vi.fn(), kieGeminiJson: vi.fn(), createTask: vi.fn(), pollTaskResult: vi.fn()
}));
vi.mock('@/lib/ai/infographicTask', () => ({ infographicViaGemini: vi.fn() }));

const direct = { provider: 'gemini', model: 'gemini-4.1-flash' } as const;
const proxy = { provider: 'kie', model: 'gemini-4-1-flash' } as const;
const gpt = { provider: 'kie', model: 'gpt-6-new' } as const;
beforeEach(() => vi.resetAllMocks());

describe('isolated compatibility probes', () => {
  it('uses the recipe schema for a new GPT id and never reads deployment preferences', async () => {
    vi.mocked(kieChatText).mockResolvedValue(JSON.stringify({
      title: 'סלט עגבניות', categories: ['סלטים'], preparation_time: 5, difficulty: 'קל',
      ingredients: ['2 עגבניות', 'מלח'], instructions: ['חותכים וממליחים'], tips: []
    }));
    await probeModel(gpt, 'recipe');
    expect(kieChatText).toHaveBeenCalledWith(expect.objectContaining({
      model: gpt.model, schema: expect.objectContaining({ additionalProperties: false }),
      instructions: expect.stringContaining('מתכון')
    }));
    expect(readSettings).not.toHaveBeenCalled();
    expect(recordAttempt).toHaveBeenCalledWith('reformat', 'kie:gpt-6-new', true, true, expect.any(Number));
  });

  it('rejects invalid steps under the selected model with no backup', async () => {
    vi.mocked(generateJson).mockResolvedValue('{}');
    await expect(probeModel(direct, 'steps')).rejects.toMatchObject({ statusCode: 502 });
    expect(generateJson).toHaveBeenCalledWith(expect.objectContaining({
      model: direct.model, config: expect.objectContaining({ thinkingConfig: expect.any(Object) })
    }));
    expect(recordAttempt).toHaveBeenCalledWith('optimize_steps', 'gemini:gemini-4.1-flash', true, false, expect.any(Number));
    expect(kieGeminiJson).not.toHaveBeenCalled();
  });

  it('requires a tool call and a grounded structured menu on the same provider', async () => {
    sendMessage.mockResolvedValueOnce({ functionCalls: [{ name: 'search_recipes', id: 'abc' }] })
      .mockResolvedValueOnce({ text: '#731 סלט עגבניות' });
    vi.mocked(kieGeminiJson).mockResolvedValue(JSON.stringify({
      meals: [{ meal_type: 'ארוחת ערב', recipes: [{ recipe_id: 731, course_type: 'עיקרית', ai_reason: 'ארוחה קלה' }] }],
      reasoning: 'להגיש קר'
    }));
    await probeModel(proxy, 'menu');
    expect(sendMessage.mock.calls[1][0].message[0].functionResponse).toMatchObject({
      id: 'abc', response: { recipes: [{ id: 731 }] }
    });
    expect(kieGeminiJson).toHaveBeenCalledWith(expect.objectContaining({ model: proxy.model }));
    expect(recordAttempt).toHaveBeenCalledTimes(2);
  });

  it('never dispatches model-selected tools against live recipes', async () => {
    sendMessage.mockResolvedValueOnce({ functionCalls: [{ name: 'get_recipes_details' }] });
    await expect(probeModel(proxy, 'menu')).rejects.toMatchObject({ statusCode: 502 });
    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(kieGeminiJson).not.toHaveBeenCalled();
  });

  it('transcribes a fixed synthetic image only with the selected model', async () => {
    generateContent.mockResolvedValue({ text: JSON.stringify({
      title: 'Tomato salad', ingredients: ['2 tomatoes', 'salt'], instructions: ['Chop tomatoes, add salt.'], uncertain: []
    }) });
    await probeModel(direct, 'transcribe');
    expect(generateContent.mock.calls[0][0].model).toBe(direct.model);
    expect(generateContent.mock.calls[0][0].contents[0].parts[0].inlineData).toMatchObject({
      mimeType: 'image/png', data: expect.stringMatching(/^iVBOR/)
    });
  });

  it.each(['image', 'infographic'] as const)('checks a KIE %s task without downloading or storing it', async capability => {
    vi.mocked(createTask).mockResolvedValue({ taskId: 'test' });
    vi.mocked(pollTaskResult).mockResolvedValue(['https://example.org/result.png']);
    await probeModel({ provider: 'kie', model: 'nano-banana-3' }, capability);
    expect(createTask).toHaveBeenCalledWith('nano-banana-3', expect.objectContaining({
      aspect_ratio: capability === 'image' ? '3:2' : '2:3'
    }));
    expect(fetch).not.toHaveBeenCalled();
  });

  it('uses Google image generation without persisting the probe', async () => {
    vi.mocked(infographicViaGemini).mockResolvedValue(Buffer.from('test'));
    await probeModel({ provider: 'gemini', model: 'gemini-4-image' }, 'infographic');
    expect(infographicViaGemini).toHaveBeenCalledWith('gemini-4-image', expect.any(String), expect.any(Number));
    expect(createTask).not.toHaveBeenCalled();
  });
});
