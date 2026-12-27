import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { BadRequestError } from '@/lib/utils/api-errors';
import { classifyAiError } from '@/lib/ai/apiError';
import { adminRequest } from '@/lib/ai/control/admin';
import { readSettings, getSnapshot } from '@/lib/ai/control/store';
import { catalog, toPlan } from '@/lib/ai/control/catalog';
import { withTrial } from '@/lib/ai/control/runtime';
import type { Trial } from '@/lib/ai/control/types';
import { reformatRecipe } from '@/lib/ai/gemini/textTasks';

export const maxDuration = 60;
const sample = 'סלט מלפפונים. חותכים שני מלפפונים לפרוסות ומערבבים עם כף מיץ לימון. מגישים מיד.';
const modelId = z.string().max(150);
const trialSchema = z.union([
  z.strictObject({ models: z.tuple([modelId]) }),
  z.strictObject({ models: z.tuple([modelId, modelId]), text: z.string().trim().min(1).max(12000) })
]);

async function run(model: string, text: string): Promise<Trial> {
  const start = Date.now();
  try {
    const { primary } = toPlan({ primary: model, fallback: null });
    const output = await withTrial(primary, () => reformatRecipe(text));
    return { model, output, durationMs: Date.now() - start };
  } catch (error) {
    return { model, error: classifyAiError(error).message, durationMs: Date.now() - start };
  }
}

export function POST(request: NextRequest) {
  return adminRequest(request, async () => {
    const parsed = trialSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) throw BadRequestError('בחרו מודל לבדיקה או שני מודלים ומתכון להשוואה.');
    const [settings, snapshot] = await Promise.all([readSettings(), getSnapshot()]);
    const { models, tasks } = catalog(settings.custom, snapshot?.lifecycle);
    const options = tasks.find(task => task.id === 'reformat')!.primaryOptions;
    const ids = parsed.data.models;
    if (new Set(ids).size !== ids.length || ids.some(id =>
      !options.includes(id) || !models.some(model => model.id === id && model.available))) {
      throw BadRequestError('בחרו מודלים שונים עם חיבור מוגדר לסידור מתכון.');
    }
    const text = 'text' in parsed.data ? parsed.data.text : sample;
    return { results: await Promise.all(ids.map(id => run(id, text))) };
  });
}
