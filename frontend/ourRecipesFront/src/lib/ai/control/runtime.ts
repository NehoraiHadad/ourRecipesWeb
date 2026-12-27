import { AsyncLocalStorage } from 'node:async_hooks';
import { logger } from '@/lib/logger';
import { ApiError } from '@/lib/utils/api-errors';
import type { AiModelAssignment } from '../models';
import { defaults, modelId, toPlan } from './catalog';
import { readSettings, recordAttempt } from './store';
import type { ModelPlan, Task } from './types';

// An A/B run cannot affect simultaneous user requests or trigger a fallback.
const trial = new AsyncLocalStorage<AiModelAssignment>();

export function withTrial<T>(model: AiModelAssignment, run: () => Promise<T>) {
  return trial.run(model, run);
}

async function bounded<T>(work: Promise<T>, ms: number) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([work, new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('AI database timeout')), ms);
    })]);
  } finally {
    clearTimeout(timer);
  }
}

export async function resolvePlan(task: Task): Promise<ModelPlan> {
  const model = trial.getStore();
  if (model && task === 'reformat') return { primary: model };
  try {
    const { overrides } = await bounded(readSettings(), 3000);
    return toPlan(overrides[task] ?? defaults(task));
  } catch {
    // A lost connection must not silently change which provider gets a recipe.
    logger.warn({ task }, 'AI routing unavailable');
    throw new ApiError(503, 'לא ניתן לקרוא את הגדרות ה־AI כרגע. נסו שוב בעוד רגע.');
  }
}

export async function runAttempt<T>(task: Task, model: AiModelAssignment, run: () => Promise<T>): Promise<T> {
  const start = Date.now();
  let success = false;
  try {
    const result = await run();
    success = result != null;
    return result;
  } finally {
    const elapsed = Math.max(0, Date.now() - start);
    try {
      await bounded(recordAttempt(task, modelId(model), !!trial.getStore(), success, elapsed), 800);
    } catch {
      logger.warn({ task }, 'AI metrics write unavailable');
    }
  }
}
