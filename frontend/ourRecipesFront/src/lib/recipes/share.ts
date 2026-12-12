import { createHmac, timingSafeEqual } from 'node:crypto';

type Revision = { id: number; telegram_id: number; updated_at: Date | null };

/** A capability for one revision only. Its format is deliberately distinct from a session JWT. */
export function recipeShareProof(recipe: Revision) {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error('Recipe sharing is unavailable');
  return createHmac('sha256', secret)
    .update(`recipe-share:v1:${recipe.id}:${recipe.telegram_id}:${recipe.updated_at?.toISOString() ?? ''}`)
    .digest('base64url');
}

export function matchesRecipeProof(recipe: Revision, value: string) {
  return /^[A-Za-z0-9_-]{43}$/.test(value) &&
    timingSafeEqual(Buffer.from(recipeShareProof(recipe)), Buffer.from(value));
}
