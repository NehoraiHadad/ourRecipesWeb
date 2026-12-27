// @vitest-environment node
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET, PUT } from '@/app/api/manage/ai/route';
import { POST as probe, DELETE as remove, GET as summary } from '@/app/api/manage/ai/models/route';
import { GET as daily } from '@/app/api/cron/ai-models/route';
import { POST } from '@/app/api/manage/ai/test/route';
import { resolvePlan, runAttempt } from '@/lib/ai/control/runtime';
import { signSession } from '@/lib/auth';

const mocks = vi.hoisted(() => ({
  allowed: vi.fn(), saveSettings: vi.fn(), recordAttempt: vi.fn(), readSettings: vi.fn(), getSnapshot: vi.fn(), probe: vi.fn()
}));
vi.mock('@/lib/ai/control/probe', () => ({ probeModel: mocks.probe }));
vi.mock('@/lib/ai/control/store', () => ({ ...mocks, metrics: async () => [] }));
vi.mock('@/lib/auth/permissions', async importOriginal => ({
  ...await importOriginal<typeof import('@/lib/auth/permissions')>(), checkEditPermission: mocks.allowed
}));

const main = 'kie:gpt-5-6-luna';
const other = 'kie:gemini-3-8-flash';
const google = 'gemini:gemini-3.8-flash';
const base = { version: 1, overrides: {}, prices: {} };
let token: string;
function request(method: string, body?: unknown, auth = token) {
  return new NextRequest('http://localhost/api/manage/ai', {
    method, headers: { 'Content-Type': 'application/json', authorization: 'Bearer ' + auth },
    body: JSON.stringify(body)
  });
}

beforeEach(async () => {
  vi.resetAllMocks();
  vi.stubEnv('KIE_API_KEY', 'fixture-secret');
  vi.stubEnv('GOOGLE_API_KEY', 'test-google');
  vi.stubEnv('JWT_SECRET', crypto.randomUUID());
  token = await signSession({ sub: '123', type: 'telegram' });
  mocks.allowed.mockResolvedValue(true);
  mocks.readSettings.mockResolvedValue(base);
  mocks.getSnapshot.mockResolvedValue({ ids: [], lifecycle: {}, checkedAt: new Date().toISOString(), warnings: [] });
});
afterEach(() => { vi.unstubAllEnvs(); });

describe('AI controls', () => {
  it('checks each route before reading settings, spending credits or saving', async () => {
    expect((await GET(request('GET', undefined, 'invalid'))).status).toBe(401);
    const guest = await signSession({ sub: 'guest_x', type: 'guest' });
    expect((await PUT(request('PUT', base, guest))).status).toBe(403);
    mocks.allowed.mockResolvedValue(false);
    expect((await POST(request('POST', { models: [main] }))).status).toBe(403);
    expect(mocks.readSettings).not.toHaveBeenCalled();
    expect(mocks.saveSettings).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('returns only public metadata and supported task choices', async () => {
    const result = await GET(request('GET'));
    expect(result.headers.get('cache-control')).toContain('no-store');
    const { data } = await result.json();
    expect(data.tasks).toHaveLength(8);
    expect(data.tasks).toContainEqual(expect.objectContaining({
      id: 'infographic', defaults: expect.objectContaining({ fallback: 'gemini:gemini-3-pro-image' })
    }));
    expect(JSON.stringify(data)).not.toMatch(/test-google|fixture-secret/);
  });

  it.each([
    { transcribe: { primary: google, fallback: main } },
    { menu_agent: { primary: main, fallback: null } },
    { image: { primary: google, fallback: null } },
    { suggest: { primary: other, fallback: other } },
    { refine: { primary: 'kie:unknown', fallback: null } },
    { unknown: { primary: google, fallback: null } }
  ])('rejects unsupported routing (%#)', async overrides => {
    expect((await PUT(request('PUT', { ...base, overrides }))).status).toBe(400);
    expect(mocks.saveSettings).not.toHaveBeenCalled();
  });

  it('prevents new selections with missing credentials and invalid prices', async () => {
    vi.stubEnv('KIE_API_KEY', '');
    const overrides = { suggest: { primary: main, fallback: null } };
    expect((await PUT(request('PUT', { ...base, overrides }))).status).toBe(400);
    expect((await PUT(request('PUT', { ...base, prices: { [google]: -1 } }))).status).toBe(400);
  });

  it('uses saved routing on the next call and allows explicit removal of fallback', async () => {
    const overrides = { refine: { primary: google, fallback: null } };
    mocks.saveSettings.mockImplementation(settings => mocks.readSettings.mockResolvedValue(settings));
    expect((await PUT(request('PUT', { ...base, overrides }))).status).toBe(200);
    expect(await resolvePlan('refine')).toEqual({ primary: { provider: 'gemini', model: 'gemini-3.8-flash' } });
    expect((await PUT(request('PUT', base))).status).toBe(200);
    expect((await resolvePlan('refine')).primary.provider).toBe('kie');
  });

  it('isolates two parallel trials, preserves a partial success and never retries on the alternate model', async () => {
    const recipe = { title: 'מרק', categories: ['מרק'], preparation_time: 20, difficulty: 'קל',
      ingredients: ['גזר'], instructions: ['מבשלים'], tips: [] };
    vi.mocked(fetch).mockImplementation(async url => String(url).includes('codex')
      ? Response.json({ error: 'private diagnostic' }, { status: 429 })
      : Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(recipe) }] } }] }));
    const result = await POST(request('POST', { models: [main, other], text: 'גזר מבושל' }));
    const { data } = await result.json();
    expect(data.results[0].error).toMatch(/מגבלת/);
    expect(data.results[1].output).toContain('מרק');
    expect(JSON.stringify(data)).not.toContain('private diagnostic');
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(mocks.recordAttempt).toHaveBeenCalledWith('reformat', main, true, false, expect.any(Number));
    expect(mocks.recordAttempt).toHaveBeenCalledWith('reformat', other, true, true, expect.any(Number));
    expect(mocks.saveSettings).not.toHaveBeenCalled();
    expect((await resolvePlan('reformat')).fallback?.provider).toBe('gemini');
  });

  it('checks all trials before calling a paid provider', async () => {
    for (const models of [[main, main], [main, 'kie:nano-banana-pro'], [other, 'unknown']]) {
      expect((await POST(request('POST', { models, text: 'מרק' }))).status).toBe(400);
    }
    expect(fetch).not.toHaveBeenCalled();
  });

  it('keeps successful output if logging fails and avoids rerouting on a settings outage', async () => {
    mocks.recordAttempt.mockRejectedValue(new Error());
    const { primary } = await resolvePlan('suggest');
    expect(await runAttempt('suggest', primary, async () => 'ok')).toBe('ok');
    mocks.readSettings.mockRejectedValue(new Error());
    await expect(resolvePlan('suggest')).rejects.toMatchObject({ statusCode: 503 });
  });
});

describe('dynamic model enrollment', () => {
  const id = 'gemini:gemini-9.1-flash';
  const candidate = { id, capability: 'recipe' };
  const overrides = { suggest: { primary: id, fallback: null } };

  it('requires the server probe, grants just its capability and protects active routes', async () => {
    mocks.saveSettings.mockImplementation((settings, custom = settings.custom) => {
      mocks.readSettings.mockResolvedValue({ ...settings, custom });
    });
    expect((await PUT(request('PUT', { ...base, overrides }))).status).toBe(400);
    expect((await PUT(request('PUT', { ...base, overrides, custom: [candidate] }))).status).toBe(400);
    const result = await probe(request('POST', candidate));
    expect(result.status).toBe(200);
    expect(mocks.probe).toHaveBeenCalledWith({ provider: 'gemini', model: 'gemini-9.1-flash' }, 'recipe');
    const { data } = await result.json();
    expect(data.custom).toMatchObject([candidate]);
    expect(data.overrides).toEqual({});
    expect(data.models.find((row: { id: string }) => row.id === id).capabilities).toEqual(['recipe']);
    const invalid = { ...base, overrides: { menu_agent: overrides.suggest } };
    expect((await PUT(request('PUT', invalid))).status).toBe(400);
    mocks.saveSettings.mockImplementation(settings => {
      mocks.readSettings.mockResolvedValue({ ...settings, custom: data.custom });
    });
    expect((await PUT(request('PUT', { ...base, overrides }))).status).toBe(200);
    expect(await resolvePlan('suggest')).toEqual({ primary: { provider: 'gemini', model: 'gemini-9.1-flash' } });
    expect((await remove(request('DELETE', candidate))).status).toBe(409);
    mocks.readSettings.mockResolvedValue({ ...base, custom: data.custom });
    expect((await remove(request('DELETE', candidate))).status).toBe(200);
    expect(mocks.saveSettings).toHaveBeenLastCalledWith(expect.anything(), []);
  });

  it.each(['gemini:gemini-3/../../secret', 'kie:https://example.org', 'kie:gpt-5?query', 'gemini:gemini-tts',
    'kie:gemini-3#fragment', 'gemini:gemini-3.8-flash-tts', 'kie:gpt-image-2-text-to-image'])(
    'rejects unsafe or mismatched recipe ID %s before any paid calls', async invalid => {
      expect((await probe(request('POST', { ...candidate, id: invalid }))).status).toBe(400);
      expect(mocks.probe).not.toHaveBeenCalled();
    });

  it('does not register failed checks, return provider details, or allow unauthorized trials', async () => {
    mocks.probe.mockRejectedValue(new Error('secret text'));
    const response = await probe(request('POST', candidate));
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain('secret text');
    mocks.allowed.mockResolvedValue(false);
    expect((await probe(request('POST', candidate))).status).toBe(403);
    expect((await remove(request('DELETE', candidate))).status).toBe(403);
    expect(mocks.probe).toHaveBeenCalledTimes(1);
    expect(mocks.saveSettings).not.toHaveBeenCalled();
  });

  it('surfaces lifecycle alerts, rejects retired models and checks the cron secret', async () => {
    mocks.getSnapshot.mockResolvedValue({
      ids: [], lifecycle: { [id]: { status: 'retired' }, [main]: { status: 'scheduled' } },
      checkedAt: new Date().toISOString(), warnings: []
    });
    expect((await probe(request('POST', candidate))).status).toBe(400);
    expect(mocks.probe).not.toHaveBeenCalled();
    expect((await (await summary(request('GET'))).json()).data.affected).toBe(1);
    vi.stubEnv('CRON_SECRET', 'test-cron');
    expect((await daily(request('GET'))).status).toBe(401);
    expect((await daily(request('GET', undefined, 'test-cron'))).status).toBe(200);
  });
});
