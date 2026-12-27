import { prisma } from '@/lib/prisma';
import { ConflictError } from '@/lib/utils/api-errors';
import type { Metric, Settings, Task } from './types';

export async function readSettings(): Promise<Settings> {
  const row = await prisma.aiSettings.findUnique({ where: { id: 1 } });
  if (!row) return { version: 0, overrides: {}, prices: {} };
  return {
    version: row.version,
    overrides: row.overrides as Settings['overrides'],
    prices: row.prices as Settings['prices']
  };
}

// Apply a complete revision in one compare-and-swap. The seed also covers
// local databases created via prisma db push without running deployment SQL.
export async function saveSettings({ version, overrides, prices }: Settings) {
  if (!version) {
    await prisma.$executeRaw`INSERT INTO ai_settings(id) VALUES (1) ON CONFLICT DO NOTHING`;
  }
  const saved = await prisma.aiSettings.updateMany({
    where: { id: 1, version },
    data: { version: { increment: 1 }, overrides, prices }
  });
  if (!saved.count) throw ConflictError('ההגדרות השתנו בחלון אחר. טענו מחדש לפני שמירה.');
}

export async function recordAttempt(task: Task, model: string, trial: boolean, success: boolean, ms: number) {
  await prisma.$executeRaw`
    INSERT INTO ai_usage (day, task, model, trial, attempts, successes, duration_ms)
    VALUES ((now() AT TIME ZONE 'UTC')::date, ${task}, ${model}, ${trial}, 1, ${success ? 1 : 0}, ${ms})
    ON CONFLICT (day, task, model, trial) DO UPDATE SET
      attempts = ai_usage.attempts + 1,
      successes = ai_usage.successes + excluded.successes,
      duration_ms = ai_usage.duration_ms + excluded.duration_ms`;
}

export async function metrics(prices: Settings['prices']): Promise<Metric[]> {
  const rows = await prisma.$queryRaw<Omit<Metric, 'costUsd'>[]>`
    SELECT task, model, trial, sum(attempts)::int AS attempts, sum(successes)::int AS successes,
      round(sum(duration_ms) / sum(attempts))::int AS "averageMs"
    FROM ai_usage WHERE day >= (now() AT TIME ZONE 'UTC')::date - 29
    GROUP BY task, model, trial ORDER BY trial, attempts DESC, task, model`;
  return rows.map(row => ({
    ...row,
    costUsd: prices[row.model] == null ? null : prices[row.model] * row.attempts / 1000
  }));
}
