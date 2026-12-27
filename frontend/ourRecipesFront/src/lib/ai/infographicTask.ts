import { resolvePlan, runAttempt } from './control/runtime';
import { assertGeminiComplete } from './gemini/completion';
import { GoogleGenAI } from '@google/genai';
import { logger } from '@/lib/logger';
import { createTask, pollTaskResult, kieImageInput } from '@/lib/ai/kie';
import { storeGeneratedImage, storeGeneratedBytes } from '@/lib/ai/media';
import { observeGemini } from './gemini/observe';
import { imageDeadline, remainingMs } from './imageDeadline';
import { buildInfographicPrompt } from './imagePrompts';

const log = logger.child({ context: 'ai/infographicTask' });

export async function generateRecipeInfographic(recipeContent: string): Promise<string> {
  log.debug({ contentLength: recipeContent.length }, 'Generating recipe infographic');

  const deadline = imageDeadline();
  const prompt = buildInfographicPrompt(recipeContent);

  const { primary, fallback } = await resolvePlan('infographic');
  try {
    return await runAttempt('infographic', primary, async () => {
      const { model } = primary;
      const { taskId } = await createTask(model, kieImageInput(model, prompt, { resolution: '2K', aspectRatio: '2:3' }));
      const [resultUrl] = await pollTaskResult(taskId, { timeoutMs: remainingMs(deadline, fallback ? 35_000 : 20_000) });
      if (!resultUrl) {
        throw new Error(`KIE task ${taskId} succeeded with no result URL`);
      }

      const blobUrl = await storeGeneratedImage(resultUrl, `infographic-${taskId}`, deadline);
      log.info({ taskId, model }, 'Recipe infographic generated via KIE');
      return blobUrl;
    });
  } catch (error) {
    // Avoid a second paid request if a slow download consumed the reserve.
    if (!fallback || deadline - Date.now() < 20_000) throw error;
    log.warn('KIE infographic generation failed, falling back to direct Gemini');
    return runAttempt('infographic', fallback, async () => {
      const bytes = await infographicViaGemini(fallback.model, prompt, deadline);
      return storeGeneratedBytes(bytes, `infographic-fallback-${Date.now()}`, deadline);
    });
  }
}

// Prefer the separate billing-enabled Google project when configured.
export async function infographicViaGemini(model: string, prompt: string, deadline: number): Promise<Buffer> {
  const apiKey = process.env.GOOGLE_API_KEY_NANO_BANANA?.trim() ||
    process.env.GOOGLE_API_KEY?.trim() || process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) throw new Error('Google image generation key is not configured');
  const client = new GoogleGenAI({ apiKey });

  const response = await observeGemini('infographic', model, () => client.models.generateContent({
    model,
    contents: prompt,
    config: {
      responseModalities: ['IMAGE'],
      // Gemini 2.5 Flash Image supports aspect ratio but only its native resolution.
      imageConfig: model.startsWith('gemini-2.') ? { aspectRatio: '2:3' } : { aspectRatio: '2:3', imageSize: '2K' },
      abortSignal: AbortSignal.timeout(remainingMs(deadline, 8_000))
    }
  }));

  assertGeminiComplete(response);
  // Select one final image. Joining multiple parts can concatenate distinct images.
  const parts = response.candidates?.[0]?.content?.parts;
  const base64 = parts
    ? parts.find(part => !part.thought && part.inlineData?.mimeType?.startsWith('image/'))?.inlineData?.data
    : response.data;
  if (!base64) {
    throw new Error('No image generated in Gemini fallback response');
  }

  return Buffer.from(base64, 'base64');
}
