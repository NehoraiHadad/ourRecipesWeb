/**
 * @vitest-environment node
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { kieChatText } from '@/lib/ai/kie/chat';
import { kieGeminiJson } from '@/lib/ai/kie/geminiJson';
import { KieApiError } from '@/lib/ai/kie/client';

const fetchMock = vi.mocked(global.fetch);

function jsonResponse(body: unknown, ok = true, status = 200): Response {
  return {
    ok,
    status,
    json: async () => body
  } as unknown as Response;
}

beforeEach(() => {
  vi.clearAllMocks();
  process.env.KIE_API_KEY = 'test-key';
});

describe('kieChatText', () => {
  it('posts to the Codex responses endpoint and concatenates message output text', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        output: [
          { type: 'reasoning', content: [{ type: 'text', text: 'ignored' }] },
          { type: 'message', content: [{ type: 'output_text', text: 'שלום ' }, { type: 'output_text', text: 'עולם' }] }
        ],
        usage: { input_tokens: 10, output_tokens: 5, output_tokens_details: { reasoning_tokens: 2 } }
      })
    );

    const text = await kieChatText({ model: 'gpt-5-6-luna', instructions: 'be nice', input: 'hi' });

    expect(text).toBe('שלום עולם');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.kie.ai/codex/v1/responses');
    expect(init?.method).toBe('POST');
    expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer test-key');
    expect((init?.headers as Record<string, string>)['Content-Type']).toBe('application/json');
    expect(JSON.parse(init?.body as string)).toEqual({
      model: 'gpt-5-6-luna',
      stream: false,
      instructions: 'be nice',
      input: 'hi',
      reasoning: { effort: 'low' }
    });
  });

  it('sends a schema as a strict text.format json_schema (and omits text otherwise)', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ output: [{ type: 'message', content: [{ text: '{}' }] }] }));

    const schema = { type: 'object', properties: {}, required: [], additionalProperties: false };
    await kieChatText({ model: 'gpt-5-6-luna', instructions: 'x', input: 'y', schema });

    const [, init] = fetchMock.mock.calls[0];
    expect(JSON.parse(init?.body as string).text).toEqual({
      format: { type: 'json_schema', name: 'response', strict: true, schema }
    });
  });

  it('respects a custom reasoning effort', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ output: [{ type: 'message', content: [{ text: 'ok' }] }] }));

    await kieChatText({ model: 'gpt-5-6-luna', instructions: 'x', input: 'y', reasoningEffort: 'high' });

    const [, init] = fetchMock.mock.calls[0];
    expect(JSON.parse(init?.body as string).reasoning).toEqual({ effort: 'high' });
  });

  it('throws KieApiError on a non-2xx response with a {code, msg} body', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ code: 401, msg: 'unauthorized' }, false, 401));

    await expect(kieChatText({ model: 'gpt-5-6-luna', instructions: 'x', input: 'y' })).rejects.toMatchObject({
      name: 'KieApiError',
      code: 401
    });
  });

  it('throws KieApiError on a non-2xx response with a {status, error, message} body', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ status: 'error', error: 'rate_limited', message: 'too many requests' }, false, 429)
    );

    await expect(kieChatText({ model: 'gpt-5-6-luna', instructions: 'x', input: 'y' })).rejects.toMatchObject({
      name: 'KieApiError',
      code: 429
    });
  });

  it('throws KieApiError when the output has no message text (treated as a failure)', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ output: [{ type: 'reasoning', content: [{ text: 'thinking' }] }] }));

    await expect(kieChatText({ model: 'gpt-5-6-luna', instructions: 'x', input: 'y' })).rejects.toBeInstanceOf(
      KieApiError
    );
  });

  it('throws KieApiError when KIE_API_KEY is unset', async () => {
    delete process.env.KIE_API_KEY;

    await expect(kieChatText({ model: 'gpt-5-6-luna', instructions: 'x', input: 'y' })).rejects.toBeInstanceOf(
      KieApiError
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('throws KieApiError on a network failure', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));

    await expect(kieChatText({ model: 'gpt-5-6-luna', instructions: 'x', input: 'y' })).rejects.toBeInstanceOf(
      KieApiError
    );
  });
});

describe('KIE text transport', () => {
  it.each([
    { output: [{ type: 'message', content: [{ type: 'refusal', refusal: 'private' }, { text: '{}' }] }] },
    { status: 'incomplete', incomplete_details: { reason: 'content_filter' } }
  ])('rejects blocked Responses output without exposing content (%#)', async body => {
    fetchMock.mockResolvedValue(jsonResponse(body));
    await expect(kieChatText({ model: 'gpt', instructions: 'x', input: 'y' }))
      .rejects.toMatchObject({ statusCode: 422, message: expect.not.stringContaining('private') });
  });

  it('rejects a partially completed message even if the outer status says completed', async () => {
    fetchMock.mockResolvedValue(jsonResponse({
      status: 'completed', output: [{ type: 'message', status: 'incomplete', content: [{ text: '{}' }] }]
    }));
    await expect(kieChatText({ model: 'gpt', instructions: 'x', input: 'y' })).rejects.toMatchObject({ code: 502 });
  });

  it.each([['MAX_TOKENS', 502], ['SAFETY', 422], ['OTHER', 502]])(
    'rejects valid-looking Gemini JSON when finishReason is %s', async (finishReason, statusCode) => {
      fetchMock.mockResolvedValue(jsonResponse({ candidates: [{ finishReason, content: { parts: [{ text: '{}' }] } }] }));
      await expect(kieGeminiJson({ model: 'gemini-3-8-flash', schema: {}, prompt: 'x' }))
        .rejects.toMatchObject({ statusCode });
    }
  );

  it.each([
    { status: 'incomplete' },
    { incomplete_details: { reason: 'max_output_tokens' } }
  ])('rejects incomplete responses even when partial output looks usable (%#)', async fields => {
    fetchMock.mockResolvedValue(jsonResponse({ ...fields, output: [{ type: 'message', content: [{ text: '{}' }] }] }));
    await expect(kieChatText({ model: 'gpt', instructions: 'x', input: 'y' })).rejects.toMatchObject({ code: 502 });
  });

  it('does not start a request after its deadline', async () => {
    await expect(kieGeminiJson({ model: 'gemini', schema: {}, prompt: 'x', deadlineMs: Date.now() - 1 }))
      .rejects.toMatchObject({ code: 408 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('preserves embedded upstream errors without exposing private provider text', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ error: { code: 429, message: 'secret' } }));
    await expect(kieGeminiJson({ model: 'gemini', schema: {}, prompt: 'x' }))
      .rejects.toMatchObject({ code: 429, message: expect.not.stringContaining('secret') });
  });

  it('ignores Gemini thought parts when assembling JSON', async () => {
    const parts = [{ thought: true, text: 'reasoning' }, { text: '{' }, { text: '}' }];
    fetchMock.mockResolvedValue(jsonResponse({ candidates: [{ content: { parts } }] }));
    await expect(kieGeminiJson({ model: 'gemini-3-8-flash', schema: {}, prompt: 'x' })).resolves.toBe('{}');
  });
});

describe('version-aware provider options', () => {
  it.each([['gpt-4o', false], ['gpt-6-1', true]] as const)('selects reasoning for %s', async (model, supported) => {
    fetchMock.mockResolvedValue(jsonResponse({ output: [{ type: 'message', content: [{ text: '{}' }] }] }));
    await kieChatText({ model, instructions: 'test', input: 'test' });
    const body = JSON.parse(fetchMock.mock.calls[0][1]!.body as string);
    expect(Boolean(body.reasoning)).toBe(supported);
  });

  it.each([['gemini-2-5-flash', false], ['gemini-4-1-flash', true]] as const)('selects thinking for %s', async (model, supported) => {
    fetchMock.mockResolvedValue(jsonResponse({ candidates: [{ content: { parts: [{ text: '{}' }] } }] }));
    await kieGeminiJson({ model, prompt: 'test', schema: {} });
    const body = JSON.parse(fetchMock.mock.calls[0][1]!.body as string);
    expect(Boolean(body.generationConfig.thinkingConfig)).toBe(supported);
  });
});
