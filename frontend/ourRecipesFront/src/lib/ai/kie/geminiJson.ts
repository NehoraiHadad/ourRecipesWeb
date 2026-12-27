/**
 * KIE.ai Gemini proxy — structured-JSON generation through KIE's native
 * Gemini endpoint (`/gemini/v1/models/<model>:streamGenerateContent` with
 * `stream: false`). Same request/response wire format as Google's own REST
 * API, including `responseSchema`, so `@google/genai`'s `Schema` objects
 * serialize straight into it.
 *
 * Exists because direct Google calls proved unreliable under load in
 * production (503s and >45s hangs on 2026-08-25 took `optimize-steps` down
 * with a 504), while the same model answered in ~6s through KIE. KIE model
 * ids use dashes (`gemini-3-8-flash`), not dots.
 */
import { supportsThinkingLevel } from '../gemini/thinking';
import type { Schema } from '@google/genai';
import { assertGeminiComplete } from '../gemini/completion';
import { logger } from '@/lib/logger';
import { requestKieText } from './textRequest';
import { KieApiError } from './client';

const GEMINI_API_ROOT = 'https://api.kie.ai/gemini/v1/models';

const log = logger.child({ context: 'ai/kie/geminiJson' });

export interface KieGeminiJsonOptions {
  model: string;
  deadlineMs?: number;
  prompt: string;
  schema: Schema;
}

interface KieGeminiResponseBody {
  promptFeedback?: { blockReason?: string };
  candidates?: Array<{ finishReason?: string; content?: { parts?: Array<{ text?: string; thought?: boolean }> } }>;
  usageMetadata?: { thoughtsTokenCount?: number; candidatesTokenCount?: number };
  credits_consumed?: number;
  error?: { code?: number };
}

/**
 * Generates schema-constrained JSON and returns the raw text — callers parse
 * and validate, exactly like `gemini/generate.ts#generateJson`. Throws
 * `KieApiError` on any failure (missing key, network, non-2xx, in-body error,
 * empty answer) so callers can fall back to direct Gemini on any throw.
 */
export async function kieGeminiJson({ model, prompt, schema, deadlineMs }: KieGeminiJsonOptions): Promise<string> {
  const body = await requestKieText<KieGeminiResponseBody>(
    'geminiJson', `${GEMINI_API_ROOT}/${model}:streamGenerateContent`, {
      stream: false,
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema: schema,
        ...(supportsThinkingLevel(model) ? { thinkingConfig: { thinkingLevel: 'low' } } : {})
      }
    }, deadlineMs
  );

  assertGeminiComplete(body);
  const text = (body.candidates?.[0]?.content?.parts ?? [])
    .filter(part => !part.thought && typeof part.text === 'string')
    .map(part => part.text).join('');
  if (!text.trim()) {
    log.warn({ model }, 'KIE Gemini JSON call returned empty text');
    throw new KieApiError({ method: 'geminiJson', code: 502, description: 'KIE Gemini returned empty text' });
  }

  const usage = body.usageMetadata;
  log.info({
    model,
    outputTokens: Number.isSafeInteger(usage?.candidatesTokenCount) ? usage?.candidatesTokenCount : undefined,
    reasoningTokens: Number.isSafeInteger(usage?.thoughtsTokenCount) ? usage?.thoughtsTokenCount : undefined,
    credits: Number.isFinite(body.credits_consumed) ? body.credits_consumed : undefined
  }, 'KIE Gemini JSON call succeeded');
  return text;
}
