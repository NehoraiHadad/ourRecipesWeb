/**
 * KIE.ai chat client — talks to GPT-5.6 Luna (and siblings) via KIE's Codex
 * `responses` endpoint. This is a different API surface than the Jobs API in
 * `./client.ts` (different root, different request/response envelope), but
 * reuses `KieApiError` so callers handle both failure modes the same way.
 *
 * The endpoint has a baked-in "Codex coding agent" system prompt; `instructions`
 * is the only way to override it, so it is a required field on every call —
 * omitting it would leak the coding-agent persona into recipe text.
 */
import { contentBlocked } from '../gemini/completion';
import { logger } from '@/lib/logger';
import { requestKieText } from './textRequest';
import { KieApiError } from './client';

const CHAT_API_URL = 'https://api.kie.ai/codex/v1/responses';
const log = logger.child({ context: 'ai/kie/chat' });

export interface KieChatTextOptions {
  model: string;
  deadlineMs?: number;
  /** Overrides the endpoint's baked-in system prompt. Required — see module docs. */
  instructions: string;
  input: string;
  reasoningEffort?: 'low' | 'medium' | 'high';
  /** Strict text.format JSON schema derived from the shared Gemini schema. */
  schema?: Record<string, unknown>;
}

interface KieChatContentItem {
  type?: string;
  text?: string;
}

interface KieChatOutputItem {
  status?: string;
  type?: string;
  content?: KieChatContentItem[];
}

interface KieChatResponseBody {
  output?: KieChatOutputItem[];
  status?: string;
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
    output_tokens_details?: { reasoning_tokens?: number };
  };
}

function extractText(output: KieChatOutputItem[] | undefined): string {
  const messages = (output ?? []).filter((item) => item.type === 'message');
  if (messages.some(item => item.content?.some(part => part.type === 'refusal'))) throw contentBlocked();
  if (messages.some(item => item.status && item.status !== 'completed')) {
    throw new KieApiError({ method: 'chat', code: 502, description: 'Incomplete assistant message' });
  }
  return messages
    .flatMap((item) => item.content ?? [])
    .filter((content) => !content.type || content.type === 'output_text' || content.type === 'text')
    .map((content) => typeof content.text === 'string' ? content.text : '')
    .join('');
}

/**
 * Calls KIE's chat endpoint and returns the concatenated assistant text.
 * Throws `KieApiError` on a missing key, a network failure, a non-2xx
 * response, or an empty output — the last is deliberate: an empty answer is
 * as much a failure as an HTTP error for callers that fall back on any throw.
 */
export async function kieChatText({
  model,
  instructions,
  input,
  reasoningEffort = 'low',
  schema,
  deadlineMs
}: KieChatTextOptions): Promise<string> {
  const body = await requestKieText<KieChatResponseBody>('chat', CHAT_API_URL, {
    model,
    stream: false,
    instructions,
    input,
    // Earlier GPT families reject the Responses reasoning option.
    ...(Number(/^gpt-(\d+)/.exec(model)?.[1]) >= 5 ? { reasoning: { effort: reasoningEffort } } : {}),
    ...(schema ? { text: { format: { type: 'json_schema', name: 'response', strict: true, schema } } } : {})
  }, deadlineMs);

  const text = extractText(body?.output);
  if (!text.trim()) {
    log.warn({ model }, 'KIE chat call returned empty output text');
    throw new KieApiError({ method: 'chat', code: 502, description: 'KIE chat returned empty output text' });
  }

  const usage = body.usage;
  const reasoning = usage?.output_tokens_details?.reasoning_tokens;
  log.info({
    model,
    inputTokens: Number.isSafeInteger(usage?.input_tokens) ? usage?.input_tokens : undefined,
    outputTokens: Number.isSafeInteger(usage?.output_tokens) ? usage?.output_tokens : undefined,
    reasoningTokens: Number.isSafeInteger(reasoning) ? reasoning : undefined
  }, 'KIE chat call succeeded');
  return text;
}
