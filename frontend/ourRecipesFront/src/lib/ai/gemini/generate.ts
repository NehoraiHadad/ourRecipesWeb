/**
 * Thin wrappers around `GoogleGenAI.models.generateContent`, adding retry +
 * timeout via `withRetry`. Callers own prompts and response parsing.
 */
import type { GenerateContentConfig, Schema } from '@google/genai';
import { assertGeminiComplete } from './completion';
import { observeGemini } from './observe';
import { getGemini } from './client';
import { withRetry } from './retry';

export interface GenerateTextOptions {
  model: string;
  prompt: string;
  config?: GenerateContentConfig;
  deadlineMs?: number;
}

export async function generateText({ model, prompt, config, deadlineMs }: GenerateTextOptions): Promise<string> {
  const operation = config?.responseMimeType === 'application/json' ? 'json' : 'text';
  const response = await observeGemini(operation, model, () => withRetry((signal) =>
    getGemini().models.generateContent({
      model,
      contents: prompt,
      config: { ...config, abortSignal: signal }
    }), { deadlineMs }
  ));
  assertGeminiComplete(response);
  return response.text ?? '';
}

export interface GenerateJsonOptions {
  model: string;
  prompt: string;
  schema: Schema;
  config?: GenerateContentConfig;
  deadlineMs?: number;
}

/**
 * Generate JSON via Gemini's structured-output mode. Returns the raw text —
 * callers parse and validate it (e.g. `optimizeRecipeSteps` against
 * `parseOptimizedSteps`).
 */
export async function generateJson({ model, prompt, schema, config, deadlineMs }: GenerateJsonOptions): Promise<string> {
  return generateText({
    model,
    prompt,
    deadlineMs,
    config: { ...config, responseMimeType: 'application/json', responseSchema: schema }
  });
}
