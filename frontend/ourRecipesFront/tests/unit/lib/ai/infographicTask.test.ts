/**
 * @vitest-environment node
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('@/lib/ai/control/runtime', () => ({
  runAttempt: vi.fn((_task, _assignment, work) => work()),
  resolvePlan: vi.fn()
}));
import { runAttempt, resolvePlan } from '@/lib/ai/control/runtime';
vi.mock('@/lib/ai/kie', () => ({
  createTask: vi.fn(),
  pollTaskResult: vi.fn(),
  getKieImageModel: vi.fn(() => 'gpt-image-2-text-to-image'),
  getKieInfographicModel: vi.fn(() => 'gpt-image-2-text-to-image'),
  kieImageInput: vi.fn((_model: string, prompt: string, options?: Record<string, unknown>) => ({ prompt, ...options }))
}));

vi.mock('@/lib/ai/media', () => ({
  storeGeneratedImage: vi.fn(),
  storeGeneratedBytes: vi.fn()
}));

const generateContentMock = vi.fn();
vi.mock('@google/genai', () => ({
  GoogleGenAI: vi.fn().mockImplementation(function (this: { models: { generateContent: typeof generateContentMock } }) {
    this.models = { generateContent: generateContentMock };
  })
}));

import { createTask, pollTaskResult } from '@/lib/ai/kie';
import { storeGeneratedImage } from '@/lib/ai/media';
import { storeGeneratedBytes } from '@/lib/ai/media';
import { generateRecipeInfographic } from '@/lib/ai/infographicTask';

const createTaskMock = vi.mocked(createTask);
const pollTaskResultMock = vi.mocked(pollTaskResult);
const storeGeneratedImageMock = vi.mocked(storeGeneratedImage);
const storeGeneratedBytesMock = vi.mocked(storeGeneratedBytes);

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(resolvePlan).mockResolvedValue({
    primary: { provider: 'kie', model: 'gpt-image-2-text-to-image' },
    fallback: { provider: 'gemini', model: 'gemini-3-pro-image' }
  });
  process.env.GOOGLE_API_KEY = 'test-key';
  delete process.env.GOOGLE_API_KEY_NANO_BANANA;
});

describe('generateRecipeInfographic', () => {
  it('returns the Blob URL from the KIE happy path', async () => {
    createTaskMock.mockResolvedValue({ taskId: 'T1' });
    pollTaskResultMock.mockResolvedValue(['https://kie.ai/infographic.jpg']);
    storeGeneratedImageMock.mockResolvedValue('https://blob.vercel-storage.com/recipes/infographic-T1-abc.jpg');

    const url = await generateRecipeInfographic('כותרת: עוגה');

    expect(url).toBe('https://blob.vercel-storage.com/recipes/infographic-T1-abc.jpg');
    expect(createTaskMock).toHaveBeenCalledWith('gpt-image-2-text-to-image', expect.objectContaining({ prompt: expect.any(String) }));
    expect(generateContentMock).not.toHaveBeenCalled();
  });

  it('falls back to direct Gemini and uploads its output to Blob when KIE fails', async () => {
    createTaskMock.mockRejectedValue(new Error('KIE createTask failed'));
    generateContentMock.mockResolvedValue({ data: 'QUJD' });
    storeGeneratedBytesMock.mockResolvedValue('https://blob.vercel-storage.com/recipes/infographic-fallback-abc.jpg');

    const url = await generateRecipeInfographic('כותרת: עוגה');

    expect(url).toBe('https://blob.vercel-storage.com/recipes/infographic-fallback-abc.jpg');
    expect(generateContentMock).toHaveBeenCalledWith(
      expect.objectContaining({
        model: 'gemini-3-pro-image',
        contents: createTaskMock.mock.calls[0][1].prompt,
        config: expect.objectContaining({ imageConfig: { aspectRatio: '2:3', imageSize: '2K' } })
      })
    );
    expect(storeGeneratedBytesMock).toHaveBeenCalledWith(expect.any(Buffer), expect.stringContaining('infographic-fallback-'), expect.any(Number));
  });

  it('honors disabled fallback and selected KIE model', async () => {
    vi.mocked(resolvePlan).mockResolvedValue({ primary: { provider: 'kie', model: 'nano-banana-2' } });
    createTaskMock.mockRejectedValue(new Error('unavailable'));
    await expect(generateRecipeInfographic('עוגה')).rejects.toThrow('unavailable');
    expect(createTaskMock).toHaveBeenCalledWith('nano-banana-2', expect.any(Object));
    expect(runAttempt).toHaveBeenCalledTimes(1);
    expect(generateContentMock).not.toHaveBeenCalled();
  });

  it('selects the final image without including intermediate thought parts', async () => {
    createTaskMock.mockRejectedValue(new Error('unavailable'));
    generateContentMock.mockResolvedValue({ candidates: [{ content: { parts: [
      { thought: true, inlineData: { mimeType: 'image/png', data: 'AAAA' } },
      { inlineData: { mimeType: 'image/png', data: 'QUJD' } }
    ] } }] });
    await generateRecipeInfographic('עוגה');
    expect(storeGeneratedBytesMock.mock.calls[0][0]).toEqual(Buffer.from('ABC'));
    expect(runAttempt).toHaveBeenCalledTimes(2);
  });

  it('skips a second paid request when a late failure leaves less than twenty seconds', async () => {
    vi.useFakeTimers();
    try {
      createTaskMock.mockResolvedValue({ taskId: 'T3' });
      pollTaskResultMock.mockResolvedValue(['https://kie.ai/late.png']);
      storeGeneratedImageMock.mockImplementationOnce(async () => {
        vi.advanceTimersByTime(96_000);
        throw new Error('late failure');
      });
      await expect(generateRecipeInfographic('כותרת: עוגה')).rejects.toThrow('late failure');
      expect(generateContentMock).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('throws when both KIE and the Gemini fallback fail', async () => {
    createTaskMock.mockRejectedValue(new Error('KIE down'));
    generateContentMock.mockResolvedValue({ data: undefined });

    await expect(generateRecipeInfographic('כותרת: עוגה')).rejects.toThrow(/No image generated/);
  });
});
