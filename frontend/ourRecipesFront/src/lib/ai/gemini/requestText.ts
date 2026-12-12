import { BadRequestError } from '@/lib/utils/api-errors';
import { parseBody } from '@/lib/utils/api-validation';

type TextField = 'text' | 'recipeText' | 'refinementRequest';

/** Validate before starting a billable request. Never truncate a recipe or user constraint. */
export async function readTextFields<T extends TextField>(request: Request, ...fields: T[]) {
  const body = await parseBody<Partial<Record<TextField, unknown>> | null>(request);
  const result = {} as Record<T, string>;
  for (const field of fields) {
    const value = body?.[field];
    const limit = field === 'refinementRequest' ? 4000 : 32000;
    const label = field === 'refinementRequest' ? 'בקשת השינוי' : 'טקסט המתכון';
    if (typeof value !== 'string' || !value.trim()) throw BadRequestError('חסר תוכן בשדה ' + label);
    if (value.length > limit) throw BadRequestError('אפשר להזין עד ' + limit + ' תווים בשדה ' + label);
    result[field] = value.trim();
  }
  return result;
}
