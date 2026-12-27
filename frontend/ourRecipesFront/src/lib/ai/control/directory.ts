import { discoverModels } from './discovery';
import { defaults } from './catalog';
import { getSnapshot, putSnapshot, readSettings } from './store';
import { tasks, type Discovery } from './types';

const HOUR = 3600_000;
let inFlight: Promise<Discovery> | undefined;

// Support dates are advisory. A failed scrape must not erase existing
// warnings or disable model management. Never use a catalog as authorization.
async function refresh(previous?: Discovery): Promise<Discovery> {
  try {
    const next = await discoverModels();
    if (previous && next.partial) {
      next.lifecycle = { ...previous.lifecycle, ...next.lifecycle };
      next.ids = Array.from(new Set([...next.ids, ...previous.ids])).filter(id =>
        !['retired', 'deprecated', 'redirected'].includes(next.lifecycle[id]?.status ?? ''));
      next.warnings.push('עקב רענון חלקי, חלק מהמידע מבוסס על בדיקות קודמות.');
    }
    await putSnapshot(next);
    return next;
  } catch {
    return {
      ids: previous?.ids ?? [], lifecycle: previous?.lifecycle ?? {},
      checkedAt: previous?.checkedAt ?? '',
      warnings: ['רענון רשימת המודלים נכשל. ייתכן שמידע התמיכה חסר או ישן.']
    };
  }
}

export async function directory(force = false): Promise<Discovery> {
  const previous = await getSnapshot();
  const age = previous ? Date.now() - Date.parse(previous.checkedAt) : Infinity;
  if (previous && age < (force ? 30_000 : 6 * HOUR)) return previous;
  if (!inFlight) inFlight = refresh(previous).finally(() => { inFlight = undefined; });
  return inFlight;
}

export async function supportSummary(force = false) {
  const [{ overrides }, snapshot] = await Promise.all([readSettings(), directory(force)]);
  const affected = new Set<string>();
  for (const task of tasks) {
    const choice = overrides[task] ?? defaults(task);
    for (const id of [choice.primary, choice.fallback]) {
      if (!id) continue;
      const status = snapshot.lifecycle[id]?.status;
      if (status && status !== 'active') affected.add(id);
    }
  }
  return { affected: affected.size, checkedAt: snapshot.checkedAt, warnings: snapshot.warnings.length };
}
