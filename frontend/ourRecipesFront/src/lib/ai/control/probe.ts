import { BadGatewayError } from '@/lib/utils/api-errors';
import { getGeminiVia } from '../gemini/client';
import { assertGeminiComplete } from '../gemini/completion';
import { withRetry } from '../gemini/retry';
import { optimizeRecipeSteps, reformatRecipe } from '../gemini/textTasks';
import { readRecipeImage } from '../gemini/transcribe';
import { remainingMs } from '../imageDeadline';
import { buildImagePrompt, buildInfographicPrompt } from '../imagePrompts';
import { infographicViaGemini } from '../infographicTask';
import { createTask, kieImageInput, pollTaskResult } from '../kie';
import { MENU_TOOL_DECLARATIONS } from '../menu/declarations';
import { finalizeMenuPlan } from '../menu/finalize';
import type { AiModelAssignment } from '../models';
import { runAttempt, withTrial } from './runtime';
import type { Capability } from './types';

const sample = 'סלט עגבניות\nמצרכים:\n2 עגבניות\nקורט מלח\nאופן ההכנה:\nחותכים את העגבניות לקוביות. מתבלים במלח ומערבבים.';
// Fixed monochrome PNG containing "Tomato salad / 2 tomatoes, salt / Chop tomatoes, add salt."
const samplePng = 'iVBORw0KGgoAAAANSUhEUgAAAU8AAABuAQAAAACPMax4AAACxUlEQVRYw+3WwWrbMBgHcHsuiF7iFyj2brtu7LKCiR5hr7CxQx+glxSC7TJYj7m2UOo3Gcopl1K/gkMOusroMJtp+vbJyYiTRY4H26BgXb4I/QLS97eVONB3aGegAx1oe+Z47RkF4HZKmsJ7UAX/hKrwdhITNg3hWtAxqS7stCLpy8hjEwJOEUaeIHZa8plPa15yTSHHDws7lTLLUEipk2OUI82WnEs8k0+XOe+mD66hnvDH7jF6XxvKeB7Vx+hdQ1Wen3dSuaZyQ7uOVfIsuy2xWaAWs3dlF60I7tUtJkQ7hR+5XRGoEDtwKjBYT7wfn3YE2zkG+lwpO7DOD9M02VwZqkWzg/Qr7U0h/ANa+Z+l7zMs2i8SEGPCXSt1xAlJJ75TEUahOPNslCodlUsOEZbVDGABtWUDGml8KQ3Fgia3UpUopS+lVJHSFzI3TV1aaAVrypB+8DCQInYttNzQrKGCQnVm28BqQynST839fmejC2iOhRRLN50hjaSUgWkWQASAd9JhmobKd5CmEUbgpRGwM5dfW6jGYKWcjzFYwmrswCmfH05rd9R78w76vT+Fgf5HKsbJ4eVMmwXZomzUUL3+gk72ab6ls6feNNS9KdUftf9IFZnXNzfFlMyBmLcwXGZfkir0ZNqmjvJYqPAOeuGxiKRTrwhB+Cx0EjFyW1RTHU3kItdJMBESHrCU5uedZ8E0wfe4tQGk8VVtKD2vDcWS/6L8N3qJ/z50nJzXtQ7i5G1tbvYbeq8TCcJKC6SvXbxeK2KooM5uB1o0fzC0CkFyQ9VoaqUZ0jfYUuANhUe1G8H2WEixrKk51h6dPcWbZl3V9SzAZgH2YbVY04nMv7Uel3iKEWiSImUBRuCyIBHERFCMHMlWrYcwjjFYwGCxAxkG6xVTqF6ZYAU9kcWWNiPffVQV7A07/dGfwt+hx8ZAB/qs6E9o2bPCkan46wAAAABJRU5ErkJggg==';

function incompatible(): never {
  throw BadGatewayError('המודל לא החזיר תשובה תקינה לדוגמה שנבדקה.');
}

// Exercise both directions of function calling. Never dispatch a model's
// tool request to the live cookbook, even if it requests a different tool.
async function menuProbe(assignment: AiModelAssignment, deadline: number) {
  const recipe = { id: 731, title: 'סלט עגבניות' };
  const preferences = { name: 'בדיקה', servings: 2, meal_types: ['ארוחת ערב'] };
  const summary = await runAttempt('menu_agent', assignment, async () => {
    const { provider, model } = assignment;
    const chat = getGeminiVia(provider).chats.create({ model });
    const systemInstruction = 'חפשו פעם אחת בעזרת search_recipes. לאחר קבלת התוצאות כתבו את המזהה עם # ואת שם המתכון בלבד.';
    const options = { deadlineMs: deadline - 30_000, retries: 0 };
    const first = await withRetry(abortSignal => chat.sendMessage({
      message: 'חפשו סלט עגבניות',
      config: { systemInstruction, abortSignal, tools: [{ functionDeclarations: MENU_TOOL_DECLARATIONS }] }
    }), options);
    assertGeminiComplete(first);
    const calls = first.functionCalls;
    if (calls?.length !== 1 || calls[0].name !== 'search_recipes') incompatible();
    const { name, id } = calls[0];
    const second = await withRetry(abortSignal => chat.sendMessage({
      message: [{ functionResponse: { name, id, response: { recipes: [recipe] } } }],
      config: { systemInstruction, abortSignal }
    }), options);
    assertGeminiComplete(second);
    if (!second.text || !/\b731\b/.test(second.text)) incompatible();
    return second.text;
  });
  await finalizeMenuPlan(preferences, summary + ' | עיקרית', new Map([[recipe.id, recipe.title]]),
    [[recipe.id]], { primary: assignment }, deadline);
}

// Test production image parameters but never upload test results to Blob.
async function imageProbe(assignment: AiModelAssignment, task: 'image' | 'infographic', deadline: number) {
  await runAttempt(task, assignment, async () => {
    const card = task === 'infographic';
    const prompt = card ? buildInfographicPrompt(sample) : buildImagePrompt(sample);
    if (assignment.provider === 'gemini') {
      if (!card) incompatible();
      const bytes = await infographicViaGemini(assignment.model, prompt, deadline);
      if (!bytes.length) incompatible();
    } else {
      const input = kieImageInput(assignment.model, prompt, card
        ? { resolution: '2K', aspectRatio: '2:3' }
        : { resolution: '1K', aspectRatio: '3:2' });
      const { taskId } = await createTask(assignment.model, input);
      if (!taskId) incompatible();
      const [url] = await pollTaskResult(taskId, { timeoutMs: remainingMs(deadline) });
      if (!url || !URL.canParse(url) || new URL(url).protocol !== 'https:') incompatible();
    }
    return true;
  });
}

/** Single assignment, synthetic data only. The route handles safe error classification. */
export async function probeModel(assignment: AiModelAssignment, capability: Capability): Promise<void> {
  const deadline = Date.now() + 100_000;
  await withTrial(assignment, async () => {
    switch (capability) {
      case 'recipe':
        await reformatRecipe(sample);
        break;
      case 'steps':
        if (!await optimizeRecipeSteps(sample)) incompatible();
        break;
      case 'transcribe': {
        if (assignment.provider !== 'gemini') incompatible();
        await runAttempt('transcribe', assignment, async () => {
          const result = await readRecipeImage(assignment.model, samplePng, 'image/png');
          if (!result.ingredients.some(line => /tomato/i.test(line))) incompatible();
          return true;
        });
        break;
      }
      case 'menu':
        await menuProbe(assignment, deadline);
        break;
      case 'image':
      case 'infographic':
        await imageProbe(assignment, capability, deadline);
        break;
      default:
        incompatible();
    }
  });
}
