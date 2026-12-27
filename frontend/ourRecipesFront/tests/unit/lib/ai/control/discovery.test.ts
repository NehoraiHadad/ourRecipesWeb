// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { googleLifecycle, googleSchedule, kieIndex, kieLifecycle, kieSpecs } from '@/lib/ai/control/lifecycle';

const table = (name: string, date: string, replacement: string) => `<table>
<tr><th>Model</th><th>Release date</th><th>Shutdown date</th><th>Recommended replacement</th></tr>
<tr><td><code>${name}</code></td><td>June 1, 2025</td><td>${date}</td><td>${replacement}</td></tr></table>`;
const schedule = [
  '## Gemini 3 models',
  table('gemini-3.8-flash', 'No shutdown date announced', ''),
  table('gemini-3.1-flash-lite', 'May 7, 2027', 'gemini-3.5-flash-lite'),
  '### Deprecated models',
  table('gemini-2.0-flash', 'June 1, 2026', 'gemini-3.6-flash'),
  table('gemini-3.7-flash', 'N/A', 'gemini-3.8-flash (automatically routes API requests to gemini-3.8-flash)')
].join('\n');
const spec = 'https://docs.kie.ai/market/gemini/gemini-3-8-flash.md';
const native = '/gemini/v1/models/gemini-3-8-flash:streamGenerateContent:\n  deprecated: false';

describe('lifecycle evidence', () => {
  it('distinguishes scheduled, retired, redirected and unscheduled endpoints', () => {
    expect(googleLifecycle(schedule)).toMatchObject({
      'gemini:gemini-3.8-flash': { status: 'active', source: googleSchedule },
      'gemini:gemini-3.1-flash-lite': { status: 'scheduled', date: '2027-05-07', replacement: 'gemini:gemini-3.5-flash-lite' },
      'gemini:gemini-2.0-flash': { status: 'retired', date: '2026-06-01' },
      'gemini:gemini-3.7-flash': { status: 'redirected', replacement: 'gemini:gemini-3.8-flash' }
    });
    expect(googleLifecycle(table('gemini-old', 'January 1, 2020', ''))['gemini:gemini-old'].status).toBe('scheduled');
    expect(googleLifecycle(table('gemini-unknown', 'TBD', ''))).toEqual({});
  });

  it('only follows supported paths under the official public index', () => {
    expect(kieSpecs(`[valid](${spec}) [duplicate](${spec})
      [wrong](https://invalid.test/market/gemini/gemini-x.md)
      [chat](https://docs.kie.ai/market/gemini/gemini-4-openai.md)`)).toEqual([spec]);
    expect(kieLifecycle(spec, '/gemini-3.1-pro/v1/chat/completions:')).toBeUndefined();
    expect(kieLifecycle(spec, '/api/v1/jobs/createTask:\n default: gpt-image-2-6/economy-text-to-image')?.[0]).toBe('kie:gpt-image-2-6/economy-text-to-image');
    expect(kieLifecycle(spec, '/api/v1/jobs/createTask:\n default: gpt-image-2-6/../../unsafe')).toBeUndefined();
    expect(kieLifecycle(spec, '/api/v1/jobs/createTask:\n default: nano-banana-3')?.[0]).toBe('kie:nano-banana-3');
  });

  it('gives explicit retirement notices precedence over the KIE OpenAPI flag', () => {
    const source = 'https://docs.kie.ai/market/chat/gpt-5-5.md';
    expect(kieLifecycle(source, `/codex/v1/responses:
      deprecated: false
      No longer available. Switch to [Sol](https://docs.kie.ai/market/chat/gpt-6-1-sol)`)).toEqual([
      'kie:gpt-5-5', { status: 'retired', source, replacement: 'kie:gpt-6-1-sol' }
    ]);
    expect(kieLifecycle(spec, native + '\nDeprecated — auto-redirected')?.[1].status).toBe('redirected');
    expect(kieLifecycle(spec, native.replace('false', 'true'))?.[1].status).toBe('deprecated');
  });
});

describe('discovery', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.mocked(fetch).mockReset();
    for (const key of ['GOOGLE_API_KEY', 'GEMINI_API_KEY', 'GOOGLE_API_KEY_NANO_BANANA', 'KIE_API_KEY']) {
      vi.stubEnv(key, undefined);
    }
  });
  afterEach(() => vi.unstubAllEnvs());

  function docs(url: string) {
    if (url === googleSchedule + '.md') return new Response(schedule);
    if (url === kieIndex) return new Response('[native](' + spec + ')');
    if (url === spec) return new Response(native);
    throw new Error('Unexpected request');
  }

  it('reads public evidence without keys without marking configuration notices as transport errors', async () => {
    const { discoverModels } = await import('@/lib/ai/control/discovery');
    vi.mocked(fetch).mockImplementation(async url => docs(String(url)));
    const first = await discoverModels();
    expect(first.partial).toBe(false);
    expect(first.ids).toEqual(['kie:gemini-3-8-flash']);
    expect(first.lifecycle['gemini:gemini-2.0-flash'].status).toBe('retired');
    expect(first.warnings).toHaveLength(2);
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('paginates Google, filters methods and families, and never forwards keys to documentation', async () => {
    const { discoverModels } = await import('@/lib/ai/control/discovery');
    vi.stubEnv('GEMINI_API_KEY', 'google-secret');
    vi.stubEnv('KIE_API_KEY', 'kie-secret');
    const model = (name: string) => ({ name: 'models/' + name, supportedGenerationMethods: ['generateContent'] });
    vi.mocked(fetch).mockImplementation(async input => {
      const url = new URL(String(input));
      if (url.hostname === 'generativelanguage.googleapis.com') {
        if (url.searchParams.get('pageToken') === 'a+b&c') return Response.json({ models: [model('gemini-3.1-flash-lite')] });
        return Response.json({ models: [
          model('gemini-3.8-flash'), model('gemini-2.0-flash'), model('gemini-3.7-flash'), model('gemini-tts'),
          model('gemini-../invalid'), { name: 'models/gemini-x', supportedGenerationMethods: ['embedContent'] }
        ], nextPageToken: 'a+b&c' });
      }
      if (url.hostname === 'api.kie.ai') return Response.json({ data: [{ id: 'gpt-5.6-luna' }, { id: 'gpt-5.2' }] });
      return docs(url.href);
    });
    const result = await discoverModels();
    expect(result.ids).toEqual(['gemini:gemini-3.1-flash-lite', 'gemini:gemini-3.8-flash', 'kie:gemini-3-8-flash', 'kie:gpt-5-6-luna']);
    for (const [input, init] of vi.mocked(fetch).mock.calls) {
      expect(String(input)).not.toContain('secret');
      expect(init?.redirect).toBe('error');
      const host = new URL(String(input)).hostname;
      if (host === 'generativelanguage.googleapis.com') expect(init?.headers).toEqual({ 'x-goog-api-key': 'google-secret' });
      else if (host === 'api.kie.ai') expect(init?.headers).toEqual({ Authorization: 'Bearer kie-secret' });
      else expect(init?.headers).toBeUndefined();
    }
    expect(JSON.stringify(result)).not.toContain('secret');
  });

  it('prevents a looping page token from exhausting the request budget', async () => {
    const { discoverModels } = await import('@/lib/ai/control/discovery');
    vi.stubEnv('GOOGLE_API_KEY', 'key');
    vi.mocked(fetch).mockImplementation(async input => {
      if (String(input).includes('googleapis.com')) return Response.json({
        models: [{ name: 'models/gemini-3.8-flash', supportedGenerationMethods: ['generateContent'] }],
        nextPageToken: 'same'
      });
      return docs(String(input));
    });
    const result = await discoverModels();
    expect(result.partial).toBe(true);
    expect(result.ids).toContain('gemini:gemini-3.8-flash');
    expect(fetch).toHaveBeenCalledTimes(5);
  });

  it('keeps individual KIE specs usable when another spec is unavailable', async () => {
    const { discoverModels } = await import('@/lib/ai/control/discovery');
    vi.mocked(fetch).mockImplementation(async input => {
      if (input === kieIndex) return new Response('[native](' + spec + ') [other](https://docs.kie.ai/market/chat/gpt-6-sol.md)');
      if (String(input).includes('gpt-6-sol')) return new Response('unavailable', { status: 503 });
      return docs(String(input));
    });
    const result = await discoverModels();
    expect(result.partial).toBe(true);
    expect(result.ids).toContain('kie:gemini-3-8-flash');
  });

  it('keeps successful sources on partial outage, and uses fresh keys on manual refresh', async () => {
    const { discoverModels } = await import('@/lib/ai/control/discovery');
    vi.mocked(fetch).mockImplementation(async url => docs(String(url)));
    await discoverModels();
    vi.stubEnv('GOOGLE_API_KEY_NANO_BANANA', 'new-key');
    vi.mocked(fetch).mockImplementation(async input => {
      if (String(input).includes('googleapis.com')) return Response.json({
        models: ['gemini-3-pro-image', 'gemini-3.8-flash'].map(name => ({
          name: 'models/' + name, supportedGenerationMethods: ['generateContent']
        }))
      });
      throw new Error('private provider error');
    });
    const result = await discoverModels();
    expect(result.ids).toEqual(['gemini:gemini-3-pro-image']);
    expect(result.partial).toBe(true);
    expect(result.warnings.length).toBeGreaterThanOrEqual(2);
    expect(JSON.stringify(result)).not.toContain('private');
  });
});
