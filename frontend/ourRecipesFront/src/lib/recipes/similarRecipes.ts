import { parseIngredientLine, type StructuredIngredient } from './ingredientParser';

export type SimilarMatch = {
  telegramId: number;
  title: string;
  sameTitle: boolean;
  shared: string[];
  draftOnly: string[];
  existingOnly: string[];
  changedMeasures: { name: string; draft: string; existing: string }[];
};

export type SimilarResult = { matches: SimilarMatch[]; scanned: number; partial: boolean };

function normalize(text: string) {
  return text.normalize('NFKC').toLowerCase()
    .replace(/[\u0591-\u05bd\u05bf-\u05c7״׳"']/g, '')
    .replace(/[^א-תa-z0-9]+/g, ' ').trim();
}

function indexIngredients(ingredients: StructuredIngredient[]) {
  const indexed = new Map<string, { name: string; measures: string[] }>();
  for (const item of ingredients) {
    if (typeof item.name !== 'string') continue;
    const key = normalize(item.name);
    if (!key) continue;
    const value = indexed.get(key) ?? { name: item.name.trim(), measures: [] as string[] };
    // Keep repeated components distinct instead of summing different units.
    const measure = [item.quantity, item.unit].filter(v => typeof v === 'string' || typeof v === 'number').join(' ').trim();
    value.measures.push(measure || 'לא צוין');
    indexed.set(key, value);
  }
  return indexed;
}

export function draftIndex(title: string, ingredients: string) {
  const items = ingredients.split('\n').map(line => line.trim().replace(/^(?:[-*•]\s*|\d+[.)]\s+)/, ''))
    .filter(Boolean).map(parseIngredientLine);
  return { title: normalize(title), items: indexIngredients(items) };
}

const staples = new Set(['מלח', 'מים', 'שמן', 'פלפל', 'פלפל שחור', 'מלח ופלפל']);

export function compareRecipe(draft: ReturnType<typeof draftIndex>, row: {
  telegramId: number; title: string | null; ingredients: StructuredIngredient[];
}): { score: number; match: SimilarMatch } | undefined {
  const existing = indexIngredients(row.ingredients);
  const sameTitle = !!draft.title && draft.title === normalize(row.title ?? '');
  const common = Array.from(draft.items.keys()).filter(name => existing.has(name));
  const union = draft.items.size + existing.size - common.length;
  const similarity = union ? common.length / union : 0;
  if (!sameTitle && (common.length < 2 || similarity < .5 || common.every(item => staples.has(item)))) return;

  const changedMeasures: SimilarMatch['changedMeasures'] = [];
  const shared: string[] = [];
  const draftOnly: string[] = [];
  const existingOnly: string[] = [];
  draft.items.forEach(({name, measures}, key) => {
    const saved = existing.get(key);
    if (!saved) {
      draftOnly.push(name);
      return;
    }
    shared.push(name);
    const current = [...measures].sort().join(' + ');
    const previous = [...saved.measures].sort().join(' + ');
    if (current !== previous) changedMeasures.push({ name, draft: current, existing: previous });
  });
  existing.forEach(({name}, key) => { if (!draft.items.has(key)) existingOnly.push(name); });
  return {
    score: similarity + (sameTitle ? .35 : 0) - .1 * changedMeasures.length / Math.max(1, shared.length),
    match: { telegramId: row.telegramId, title: row.title || 'מתכון ללא כותרת',
      sameTitle, shared, changedMeasures, draftOnly, existingOnly }
  };
}
