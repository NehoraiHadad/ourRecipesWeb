export type Pan = { shape: 'round' | 'rectangle'; width: string; length: string };

function area(pan: Pan) {
  const width = Number(pan.width);
  const length = Number(pan.length);
  if (width <= 0 || (pan.shape === 'rectangle' && length <= 0)) return NaN;
  return pan.shape === 'round' ? Math.PI * (width / 2) ** 2 : width * length;
}

/** Preserve batter depth. Keep the unrounded ratio for subsequent scaling. */
export function panMultiplier(original: Pan, target: Pan): number | undefined {
  const ratio = area(target) / area(original);
  if (Number.isFinite(ratio) && ratio > 0) return ratio;
}

export const units = {
  cup: { name: 'כוס', volume: true, amount: 240 },
  tbsp: { name: 'כף', volume: true, amount: 15 },
  tsp: { name: 'כפית', volume: true, amount: 5 },
  ml: { name: 'מ״ל', volume: true, amount: 1 },
  litre: { name: 'ליטר', volume: true, amount: 1000 },
  grams: { name: 'גרם', volume: false, amount: 1 },
  kg: { name: 'ק״ג', volume: false, amount: 1000 }
} as const;
export type Unit = keyof typeof units;

export function convertMeasure(value: number, from: Unit, to: Unit): number | undefined {
  if (!Number.isFinite(value) || value <= 0 || units[from].volume !== units[to].volume) return;
  const converted = value * units[from].amount / units[to].amount;
  if (Number.isFinite(converted)) return converted;
}
