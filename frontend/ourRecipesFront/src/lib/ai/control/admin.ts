import { z } from 'zod';
import type { NextRequest } from 'next/server';
import { authErrorResponse, requireEditPermission } from '@/lib/auth';
import { BadRequestError, ForbiddenError } from '@/lib/utils/api-errors';
import { aiErrorResponse } from '../apiError';
import { directory } from './directory';
import { catalog } from './catalog';
import { metrics, readSettings, saveSettings } from './store';
import { tasks, type Dashboard, type Settings } from './types';

export async function adminRequest(request: NextRequest, action: () => Promise<unknown>) {
  try {
    const auth = await requireEditPermission(request);
    if (!auth.ok) return authErrorResponse(auth);
    if (request.method !== 'GET') {
      if (request.headers.get('sec-fetch-site') === 'cross-site') throw ForbiddenError();
      if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') {
        throw BadRequestError('נדרשת בקשת JSON.');
      }
    }
    return Response.json({ data: await action() }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    return aiErrorResponse('manage', error);
  }
}

const id = z.string().min(1).max(150);
const schema = z.strictObject({
  version: z.int().nonnegative(),
  overrides: z.partialRecord(z.enum(tasks), z.strictObject({ primary: id, fallback: id.nullable() })),
  prices: z.record(id, z.number().min(0).max(100000))
});

export async function dashboard(force = false): Promise<Dashboard> {
  const [settings, discovery] = await Promise.all([readSettings(), directory(force)]);
  return { ...settings, ...catalog(settings.custom, discovery.lifecycle), discovery, metrics: await metrics(settings.prices) };
}

export async function updateSettings(input: unknown) {
  const parsed = schema.safeParse(input);
  if (!parsed.success) throw BadRequestError('בדקו את בחירת המודלים ואת המחירים.');
  const settings: Settings = parsed.data;
  const [saved, discovery] = await Promise.all([readSettings(), directory()]);
  const { models, tasks } = catalog(saved.custom, discovery.lifecycle);
  const enabled = (key: string) => models.some(model => model.id === key && model.available);
  for (const task of tasks) {
    const choice = settings.overrides[task.id];
    if (!choice) continue;
    const { primary, fallback } = choice;
    const old = saved.overrides[task.id];
    if (old?.primary === primary && old.fallback === fallback) continue;
    if (!task.primaryOptions.includes(primary) || !enabled(primary) ||
        (fallback && (fallback === primary || !task.fallbackOptions.includes(fallback) || !enabled(fallback) ||
          (task.id === 'menu_agent' && primary.split(':')[0] === fallback.split(':')[0])))) {
      throw BadRequestError('בחרו מודלים זמינים ומתאימים לפעולה ' + task.label + '.');
    }
  }
  const known = new Set(models.map(model => model.id));
  if (Object.keys(settings.prices).some(key => !known.has(key) && settings.prices[key] !== saved.prices[key])) {
    throw BadRequestError('אפשר לקבוע מחיר למודל מהרשימה בלבד.');
  }
  await saveSettings(settings);
  return dashboard();
}
