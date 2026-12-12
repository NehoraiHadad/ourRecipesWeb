import type { GenerateContentResponse } from '@google/genai';
import { logger } from '@/lib/logger';

type Operation = 'text' | 'json' | 'menu-turn' | 'transcription' | 'infographic';
type Provider = 'gemini' | 'kie';

// Only log the explicitly allowed fields. Errors and response payloads may
// include private recipe text, provider messages, keys or inline images.
export async function observeGemini<T extends Pick<GenerateContentResponse, 'usageMetadata'>>(
  operation: Operation, model: string, request: () => Promise<T>, provider: Provider = 'gemini'
): Promise<T> {
  const start = Date.now();
  const labels = { operation, provider, model };
  try {
    const result = await request();
    const usage = result.usageMetadata;
    const count = (n?: number) => Number.isSafeInteger(n) ? n : undefined;
    logger.info({
      ...labels, durationMs: Date.now() - start, outcome: 'success',
      inputTokens: count(usage?.promptTokenCount), outputTokens: count(usage?.candidatesTokenCount),
      reasoningTokens: count(usage?.thoughtsTokenCount), totalTokens: count(usage?.totalTokenCount)
    }, 'Gemini request completed');
    return result;
  } catch (error) {
    const status = (error as { status?: number } | null)?.status;
    logger.warn({
      ...labels, durationMs: Date.now() - start, outcome: 'error',
      status: Number.isInteger(status) ? status : undefined
    }, 'Gemini request failed');
    throw error;
  }
}
