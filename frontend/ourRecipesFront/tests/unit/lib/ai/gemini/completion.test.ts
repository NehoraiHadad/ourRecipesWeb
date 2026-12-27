// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { generateJson } from '@/lib/ai/gemini/generate';

const generateContent = vi.hoisted(() => vi.fn());
vi.mock('@/lib/ai/gemini/client', () => ({ getGemini: () => ({ models: { generateContent } }) }));

describe('direct Gemini completion', () => {
  const options = { model: 'gemini-3.8-flash', prompt: 'recipe', schema: {} };
  it('checks prompt feedback even when no candidate was generated', async () => {
    generateContent.mockResolvedValue({ promptFeedback: { blockReason: 'SAFETY' } });
    await expect(generateJson(options)).rejects.toMatchObject({ statusCode: 422 });
  });

  it('rejects a truncated candidate despite syntactically valid text', async () => {
    generateContent.mockResolvedValue({ candidates: [{ finishReason: 'MAX_TOKENS' }], text: '{}' });
    await expect(generateJson(options)).rejects.toMatchObject({ statusCode: 502 });
  });

  it('passes complete output on to the domain validator', async () => {
    generateContent.mockResolvedValue({ candidates: [{ finishReason: 'STOP' }], text: '{}' });
    await expect(generateJson(options)).resolves.toBe('{}');
  });
});
