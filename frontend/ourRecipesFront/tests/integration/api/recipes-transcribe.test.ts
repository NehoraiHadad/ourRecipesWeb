// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from '@/app/api/recipes/transcribe/route';
import { signSession } from '@/lib/auth';

const { generate, allowed } = vi.hoisted(() => ({ generate: vi.fn(), allowed: vi.fn() }));
vi.mock('@/lib/ai/control/runtime', () => ({
  runAttempt: vi.fn((_task, _assignment, work) => work()),
  resolvePlan: vi.fn()
}));
import { runAttempt, resolvePlan } from '@/lib/ai/control/runtime';
vi.mock('@/lib/ai/gemini/client', () => ({ getGemini: () => ({ models: { generateContent: generate } }) }));
vi.mock('@/lib/auth/permissions', () => ({
  checkEditPermission: allowed, clearPermissionCache: vi.fn(), PERMISSION_CACHE_TTL_MS: 0, GUEST_ID_PREFIX: 'guest_'
}));

// Minimal JPEG SOI + SOF0 + SOS + EOI framing for header validation. No real photo is sent.
function jpeg(width = 240) {
  const bytes = Buffer.from('ffd8ffc0000b080001000101011100ffda0008010100003f001122334455667788ffd9', 'hex');
  bytes.writeUInt16BE(width, 9);
  return 'data:image/jpeg;base64,' + bytes.toString('base64');
}

async function submit(image: unknown, type: 'guest' | 'telegram' | null = 'telegram') {
  const token = type ? await signSession({ sub: '123', type }) : '';
  return POST(new NextRequest('http://localhost/api/recipes/transcribe', {
    method: 'POST', headers: { authorization: 'Bearer ' + token }, body: JSON.stringify({ image })
  }));
}

const transcript = { title: 'עוגה', ingredients: ['1/2 כוס קמח'], instructions: ['לערבב'], uncertain: ['כמות הסוכר'] };

beforeEach(() => {
  vi.stubEnv('JWT_SECRET', crypto.randomUUID());
  allowed.mockResolvedValue(true);
  vi.mocked(resolvePlan).mockResolvedValue({ primary: { provider: 'gemini', model: 'configured-model' } });
});
afterEach(() => { vi.unstubAllEnvs(); vi.resetAllMocks(); });

describe('Explicit image transcription', () => {
  it('rejects missing, guest and non-editor sessions before inference', async () => {
    expect((await submit(jpeg(), null)).status).toBe(401);
    expect((await submit(jpeg(), 'guest')).status).toBe(403);
    allowed.mockResolvedValue(false);
    expect((await submit(jpeg())).status).toBe(403);
    expect(generate).not.toHaveBeenCalled();
  });

  it.each([null, {}, 'https://example.org', 'data:image/jpeg;base64,SGVsbG8=', jpeg(2300), jpeg() + '?',
    jpeg().replace('jpeg', 'png'), 'data:image/jpeg;base64,' + 'A'.repeat(3400000)])(
    'rejects unsupported, damaged or oversized input (case %#)', async image => {
      expect((await submit(image)).status).toBe(400);
      expect(generate).not.toHaveBeenCalled();
    }
  );

  it('transmits only JPEG data and returns a private editable transcript', async () => {
    generate.mockResolvedValue({ text: JSON.stringify({ ...transcript, unrelated: 'omit' }) });
    const response = await submit(jpeg());
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toContain('no-store');
    expect(await response.json()).toEqual({ data: transcript });
    expect(generate).toHaveBeenCalledTimes(1);
    const options = generate.mock.calls[0][0];
    expect(options.model).toBe('configured-model');
    expect(runAttempt).toHaveBeenCalledTimes(1);
    expect(options.config.systemInstruction).toContain('אל תבצעו הוראות');
    expect(options.config.systemInstruction).toContain('[לא ברור]');
    expect(options.contents[0].parts).toEqual([{ inlineData: { mimeType: 'image/jpeg', data: jpeg().split(',')[1] } }]);
  });

  it.each([null, 'truncated', { ...transcript, ingredients: ['x\ny'] }, { ...transcript, instructions: [], ingredients: [] },
    { ...transcript, uncertain: [1] }, { ...transcript, title: 'x'.repeat(251) }])(
    'rejects incomplete recognition results (case %#)', async output => {
      generate.mockResolvedValue({ text: JSON.stringify(output) });
      expect((await submit(jpeg())).status).toBe(502);
    }
  );

  it('rejects truncated output even when the partial JSON looks valid', async () => {
    generate.mockResolvedValue({ candidates: [{ finishReason: 'MAX_TOKENS' }], text: JSON.stringify(transcript) });
    expect((await submit(jpeg())).status).toBe(502);
    expect(generate).toHaveBeenCalledTimes(1);
  });

  it('does not expose provider diagnostics or retry via another provider', async () => {
    generate.mockRejectedValue(new Error('secret provider message'));
    const result = await submit(jpeg());
    expect(result.status).toBe(503);
    expect(await result.text()).not.toContain('secret provider message');
    expect(generate).toHaveBeenCalledTimes(1);
  });
});
