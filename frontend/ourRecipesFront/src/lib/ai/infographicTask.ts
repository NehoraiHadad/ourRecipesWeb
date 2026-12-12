/**
 * Recipe infographic generation. Primary path: KIE (`getKieInfographicModel()`,
 * default `gpt-image-2-text-to-image` — typography leader, 4x cheaper,
 * cheaper + unified billing). Falls back to a direct Gemini call
 * (`gemini-3-pro-image-preview`, the pre-Wave-2 implementation) whenever the
 * KIE path throws — infographics are Hebrew-text-in-image, the more
 * failure-sensitive of the two image tasks, so a newer integration issue
 * should never take the feature down entirely.
 *
 * Split out of `imageTasks.ts` (re-exported from there) to keep both files
 * under the project's 150-line guideline.
 */
import { GoogleGenAI } from '@google/genai';
import { logger } from '@/lib/logger';
import { createTask, pollTaskResult, getKieInfographicModel, kieImageInput } from '@/lib/ai/kie';
import { storeGeneratedImage, storeGeneratedBytes } from '@/lib/ai/media';
import { observeGemini } from './gemini/observe';
import { imageDeadline, remainingMs } from './imageDeadline';
import { buildInfographicPrompt } from './imagePrompts';

const log = logger.child({ context: 'ai/infographicTask' });

const GEMINI_FALLBACK_MODEL = 'gemini-3-pro-image-preview';

/**
 * Generates a Hebrew recipe infographic. Tries KIE first; on any failure,
 * logs a warning and falls back to a direct Gemini call whose base64 output
 * is also uploaded to Blob, so both paths return the same Blob-URL shape.
 */
export async function generateRecipeInfographic(recipeContent: string): Promise<string> {
  log.debug({ contentLength: recipeContent.length }, 'Generating recipe infographic');

  const deadline = imageDeadline();
  const prompt = buildInfographicPrompt(recipeContent);

  try {
    const model = getKieInfographicModel();
    const { taskId } = await createTask(model, kieImageInput(model, prompt, { resolution: '2K', aspectRatio: '2:3' }));
    const [resultUrl] = await pollTaskResult(taskId, { timeoutMs: remainingMs(deadline, 35_000) });
    if (!resultUrl) {
      throw new Error(`KIE task ${taskId} succeeded with no result URL`);
    }

    const blobUrl = await storeGeneratedImage(resultUrl, `infographic-${taskId}`, deadline);
    log.info({ taskId, model }, 'Recipe infographic generated via KIE');
    return blobUrl;
  } catch (error) {
    // Avoid a second paid request if a slow download consumed the reserve.
    if (deadline - Date.now() < 20_000) throw error;
    log.warn('KIE infographic generation failed, falling back to direct Gemini');
    return infographicViaGemini(prompt, deadline);
  }
}

/**
 * Pre-Wave-2 direct-Gemini implementation, kept as the KIE fallback. Uses
 * `GOOGLE_API_KEY_NANO_BANANA` (a separate, billing-enabled project) when
 * configured, falling back to `GOOGLE_API_KEY` — this model requires a paid
 * plan and is not available on the free tier.
 */
async function infographicViaGemini(prompt: string, deadline: number): Promise<string> {
  const apiKey = process.env.GOOGLE_API_KEY_NANO_BANANA || process.env.GOOGLE_API_KEY || '';
  const client = new GoogleGenAI({ apiKey });

  const response = await observeGemini('infographic', GEMINI_FALLBACK_MODEL, () => client.models.generateContent({
    model: GEMINI_FALLBACK_MODEL,
    contents: prompt,
    config: {
      responseModalities: ['IMAGE'], imageConfig: { aspectRatio: '2:3', imageSize: '2K' },
      abortSignal: AbortSignal.timeout(remainingMs(deadline, 8_000))
    }
  }));

  const base64 = response.data;
  if (!base64) {
    throw new Error('No image generated in Gemini fallback response');
  }

  const buffer = Buffer.from(base64, 'base64');
  const blobUrl = await storeGeneratedBytes(buffer, `infographic-fallback-${Date.now()}`, deadline);

  log.info('Recipe infographic generated via Gemini fallback');
  return blobUrl;
}
