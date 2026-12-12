// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { logger } from '@/lib/logger';
import { observeGemini } from '@/lib/ai/gemini/observe';
import { imageDeadline, remainingMs } from '@/lib/ai/imageDeadline';

vi.mock('@/lib/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn() } }));

describe('Gemini telemetry', () => {
  it('records provider, model, elapsed time and numeric counts, never response text or unknown fields', async () => {
    const result = { text: 'private recipe', usageMetadata: {
      totalTokenCount: 31, promptTokenCount: 19, candidatesTokenCount: 12, note: 'sensitive'
    } };
    expect(await observeGemini('menu-turn', 'model', async () => result, 'kie')).toBe(result);
    expect(logger.info).toHaveBeenCalledWith(expect.objectContaining({
      durationMs: expect.any(Number), operation: 'menu-turn', model: 'model', provider: 'kie',
      totalTokens: 31, inputTokens: 19, outputTokens: 12
    }), expect.any(String));
    expect(JSON.stringify(vi.mocked(logger.info).mock.calls)).not.toMatch(/private|sensitive/);
  });

  it('preserves the provider error without logging its body', async () => {
    const error = Object.assign(new Error('private transcript'), { status: 429 });
    await expect(observeGemini('transcription', 'model', async () => { throw error; })).rejects.toBe(error);
    expect(logger.warn).toHaveBeenCalledWith(expect.objectContaining({
      status: 429, provider: 'gemini', outcome: 'error', durationMs: expect.any(Number)
    }), expect.any(String));
    expect(JSON.stringify(vi.mocked(logger.warn).mock.calls)).not.toContain('private');
  });

  it('reserves upload time and deducts previous work from the same image deadline', () => {
    vi.useFakeTimers();
    try {
      const deadline = imageDeadline();
      vi.advanceTimersByTime(30_000);
      expect(remainingMs(deadline, 35_000)).toBe(50_000);
      vi.advanceTimersByTime(77_000);
      expect(() => remainingMs(deadline, 8_000)).toThrow(/budget/);
      expect(remainingMs(deadline)).toBe(8_000);
    } finally {
      vi.useRealTimers();
    }
  });
});
