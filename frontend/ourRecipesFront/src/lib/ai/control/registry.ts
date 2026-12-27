import { z } from 'zod';
import { BadRequestError, ConflictError } from '@/lib/utils/api-errors';
import { assignment, available, catalog, defaults } from './catalog';
import { capabilities, taskCapability } from './families';
import { getSnapshot, readSettings, saveSettings } from './store';
import { capabilityNames, tasks } from './types';
import { probeModel } from './probe';

const candidate = z.strictObject({
  id: z.string().min(1).max(150), capability: z.enum(capabilityNames)
});

export async function changeModel(input: unknown, remove: boolean) {
  const parsed = candidate.safeParse(input);
  if (!parsed.success) throw BadRequestError('בדקו את מזהה המודל ואת הפעולה.');
  const { id, capability } = parsed.data;
  const settings = await readSettings();
  const custom = settings.custom ?? [];
  const remaining = custom.filter(row => row.id !== id || row.capability !== capability);
  if (remove) {
    if (remaining.length === custom.length) throw BadRequestError('המודל לא נוסף לפעולה הזאת.');
    for (const task of tasks) {
      if (taskCapability[task] !== capability) continue;
      const current = settings.overrides[task] ?? defaults(task);
      if (current.primary === id || current.fallback === id) {
        throw ConflictError('המודל בשימוש. החליפו אותו בהגדרות הפעולה לפני ההסרה.');
      }
    }
    if (!catalog(remaining).models.some(model => model.id === id)) delete settings.prices[id];
    await saveSettings(settings, remaining);
    return;
  }

  if (!capabilities(id).includes(capability)) {
    throw BadRequestError('אין חיבור מתאים לשילוב הזה של ספק, מודל ופעולה.');
  }
  if (!available(id)) throw BadRequestError('חסר מפתח לחיבור הנבחר בשרת.');
  const snapshot = await getSnapshot();
  if (snapshot?.lifecycle[id]?.status === 'retired') {
    throw BadRequestError('הספק סיים את התמיכה במודל הזה. בחרו מודל פעיל.');
  }

  // Only a real probe may add a capability. The normal settings API accepts
  // neither verified flags nor custom catalog entries from the browser.
  await probeModel(assignment(id), capability);
  if (catalog().models.some(model => model.id === id && model.capabilities?.includes(capability))) return;
  remaining.push({ id, capability, verifiedAt: new Date().toISOString() });
  await saveSettings(settings, remaining);
}
