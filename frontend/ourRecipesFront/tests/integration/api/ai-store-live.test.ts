// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { PrismaClient } from '@prisma/client';

vi.unmock('@/lib/ai/control/store');
const url = process.env.AI_TEST_DATABASE_URL;
let db: PrismaClient;
describe.skipIf(!url)('AI control on isolated PostgreSQL', () => {
  beforeAll(async () => {
    const parsed = new URL(url!);
    if (!['localhost', '127.0.0.1'].includes(parsed.hostname) || parsed.pathname !== '/ai_test') {
      throw new Error('Use the isolated local ai_test database');
    }
    vi.stubEnv('DATABASE_URL', url!);
    db = (await import('@/lib/prisma')).prisma;
  });
  afterAll(async () => { await db?.$disconnect(); vi.unstubAllEnvs(); });

  it('rejects a stale concurrent write and counts attempts atomically without persisting private input', async () => {
    const { readSettings, saveSettings, recordAttempt, metrics } = await import('@/lib/ai/control/store');
    const model = 'kie:gpt-5-6-luna';
    const settings = await readSettings();
    const next = { ...settings, prices: { [model]: 20 }, overrides: { suggest: { primary: model, fallback: null } } };
    const writes = await Promise.allSettled([saveSettings(next), saveSettings(next)]);
    expect(writes.filter(w => w.status === 'fulfilled')).toHaveLength(1);
    expect(writes.find(w => w.status === 'rejected')).toMatchObject({ reason: { statusCode: 409 } });
    expect(await readSettings()).toEqual({ ...next, version: settings.version + 1 });
    await db.aiUsage.deleteMany({ where: { model } });
    await Promise.all([recordAttempt('suggest', model, true, false, 80), recordAttempt('suggest', model, false, true, 200),
      recordAttempt('suggest', model, false, false, 100)]);
    const result = (await metrics(next.prices)).filter(row => row.model === model);
    expect(result).toMatchObject([
      { trial: false, attempts: 2, successes: 1, averageMs: 150, costUsd: 0.04 },
      { trial: true, attempts: 1, successes: 0, averageMs: 80, costUsd: 0.02 }
    ]);
    const { putSnapshot, getSnapshot } = await import('@/lib/ai/control/store');
    const snapshot = { ids: [model], lifecycle: {}, checkedAt: new Date().toISOString(), warnings: [] };
    await putSnapshot(snapshot);
    expect(await getSnapshot()).toEqual(snapshot);
    const verified = [{ id: 'gemini:gemini-9.1-flash', capability: 'recipe' as const, verifiedAt: snapshot.checkedAt }];
    await saveSettings({ ...settings, version: settings.version + 1 }, verified);
    expect((await readSettings()).custom).toEqual(verified);
    await saveSettings({ ...settings, version: settings.version + 2 });
    expect((await readSettings()).custom).toEqual(verified);
    await saveSettings({ ...settings, version: settings.version + 3 }, []);
  });
});
