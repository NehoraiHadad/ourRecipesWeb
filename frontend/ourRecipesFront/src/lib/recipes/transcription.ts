export const MAX_TRANSCRIPT_JPEG = 2500000;
export const TRANSCRIPT_EDGE = 2200;
export const UNCLEAR = '[לא ברור]';

export interface RecipeTranscription {
  title: string;
  ingredients: string[];
  instructions: string[];
  uncertain: string[];
}

/** A transcript may be missing a field. It must have actual recipe content.
 * Never turn malformed/truncated lines into a plausible-looking partial list. */
export function readTranscription(value: unknown): RecipeTranscription | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const { title, ingredients, instructions, uncertain } = value as Record<string, unknown>;
  function lines(items: unknown): items is string[] {
    return Array.isArray(items) && items.length <= 150 && items.every(item =>
      typeof item === 'string' && item.trim() && item.length <= 1500 && !/[\r\n\0]/.test(item));
  }
  if (typeof title !== 'string' || /[\r\n\0]/.test(title) || title.length > 250 ||
      !lines(ingredients) || !lines(instructions) || !lines(uncertain) ||
      (!ingredients.length && !instructions.length) || JSON.stringify(value).length > 24000) return null;
  return { title: title.trim(), ingredients, instructions, uncertain };
}
