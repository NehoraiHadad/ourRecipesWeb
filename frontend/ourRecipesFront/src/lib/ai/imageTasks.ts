/**
 * Recipe image generation — KIE (`getKieImageModel()`, default
 * `gpt-image-2-text-to-image`), replacing the retired HuggingFace SDXL path
 * (`docs/architecture/AI_UPGRADE_TASKS.md` §2A).
 *
 * Flow: create a KIE task, poll it to a result URL, then copy that URL into
 * Vercel Blob immediately (`storeGeneratedImage` — KIE only retains results
 * for 14 days, and its temporary links expire after 20 minutes). Returns the
 * permanent Blob URL, not a data URI.
 *
 * The infographic task lives in the sibling `./infographicTask` (KIE +
 * direct-Gemini fallback) but is re-exported here so callers only need one
 * import path, per `AI_UPGRADE_TASKS.md`.
 */
import { logger } from '@/lib/logger';
import { createTask, pollTaskResult, getKieImageModel, kieImageInput } from '@/lib/ai/kie';
import { storeGeneratedImage } from '@/lib/ai/media';
import { imageDeadline, remainingMs } from './imageDeadline';
import { buildImagePrompt } from './imagePrompts';

export { generateRecipeInfographic } from './infographicTask';

const log = logger.child({ context: 'ai/imageTasks' });

/**
 * Generates a recipe photo via KIE and returns its permanent Blob URL.
 */
export async function generateRecipeImage(recipeContent: string): Promise<string> {
  log.debug({ contentLength: recipeContent.length }, 'Generating recipe image');

  const deadline = imageDeadline();
  const prompt = buildImagePrompt(recipeContent);
  const model = getKieImageModel();

  // 1K: a 2K GPT Image 2 PNG runs ~10MB — past the Blob store's cap and far
  // more than a recipe card ever renders.
  const { taskId } = await createTask(model, kieImageInput(model, prompt, { resolution: '1K', aspectRatio: '3:2' }));
  const [resultUrl] = await pollTaskResult(taskId, { timeoutMs: remainingMs(deadline, 20_000) });
  if (!resultUrl) {
    throw new Error(`KIE task ${taskId} succeeded with no result URL`);
  }

  const blobUrl = await storeGeneratedImage(resultUrl, `image-${taskId}`, deadline);

  log.info({ taskId, model }, 'Recipe image generated');
  return blobUrl;
}
