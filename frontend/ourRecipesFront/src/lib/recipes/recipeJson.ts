/**
 * The structured contract for AI-authored recipes (JSON-first flow).
 *
 * Every model that writes a recipe (suggest / reformat / refine) is forced
 * onto `RECIPE_JSON_SCHEMA` via structured output — no free text, no parsing
 * guesswork. The canonical channel message is then *derived* from the JSON
 * with `formatRecipeText` (the parser's inverse), so an AI-authored recipe
 * always round-trips through `parseRecipeMessage` fully parsed.
 *
 * `parseRecipeMessage` remains the ingestion path for human-written channel
 * messages; this module is its structured twin for the AI direction.
 */
import { Type, type Schema } from '@google/genai';
import { MAX_PREP_MINUTES } from '@/lib/recipes/parserFields';
import { formatRecipeText } from '@/lib/recipes/recipeFormatter';
import {
  DIFFICULTY_HE_TO_ENUM,
  LABEL_TIPS,
  type RecipeDifficultyValue
} from '@/lib/recipes/parserLabels';

const MAX_CATEGORIES = 5;

export interface RecipeJson {
  title: string;
  categories: string[];
  ingredients: string[];
  instructions: string[];
  preparationTime?: number;
  difficulty?: RecipeDifficultyValue;
  tips: string[];
}

export const RECIPE_JSON_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    title: { type: Type.STRING, description: 'Recipe name in Hebrew, no emoji.' },
    categories: {
      type: Type.ARRAY,
      minItems: '1', maxItems: String(MAX_CATEGORIES),
      description: 'One to five Hebrew categories, e.g. "מנות עיקריות", "צמחוני".',
      items: { type: Type.STRING }
    },
    preparation_time: {
      type: Type.INTEGER,
      minimum: 1, maximum: MAX_PREP_MINUTES,
      description: 'Whole minutes until serving including waits and cooling.'
    },
    difficulty: {
      type: Type.STRING,
      description: 'One of: קל, בינוני, מורכב.',
      enum: ['קל', 'בינוני', 'מורכב']
    },
    ingredients: {
      type: Type.ARRAY,
      description: 'One ingredient per item: quantity and unit when known, plus the name in Hebrew, e.g. "2 כוסות קמח".',
      items: { type: Type.STRING }
    },
    instructions: {
      type: Type.ARRAY,
      description: 'Preparation steps in order, Hebrew, WITHOUT numbering prefixes.',
      items: { type: Type.STRING }
    },
    tips: {
      type: Type.ARRAY,
      description: 'Short Hebrew tips. Return [] when there are none.',
      items: { type: Type.STRING }
    }
  },
  required: ['title', 'categories', 'preparation_time', 'difficulty', 'ingredients', 'instructions', 'tips']
};

// Do not constrain ingredient or step counts in the schema. An empty array
// must remain possible when the source is incomplete or constraints conflict.
export function recipeJsonSchema(quickPrep = false): Schema {
  if (!quickPrep) return RECIPE_JSON_SCHEMA;
  const properties = RECIPE_JSON_SCHEMA.properties!;
  return {
    ...RECIPE_JSON_SCHEMA,
    properties: {
      ...properties,
      preparation_time: { ...properties.preparation_time, maximum: 30 }
    }
  };
}

// Channel fields are line-oriented. A newline inside a generated value must
// never become a new label (e.g. a second preparation time) after rendering.
function singleLine(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

function asStringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is string => typeof item === 'string')
    .map(singleLine)
    .filter(Boolean);
}

/** Models sometimes number steps anyway ("1. ...") — numbering is ours to add. */
function stripStepNumbering(step: string): string {
  return step.replace(/^\d+\s*[.)](?!\d)\s*/, '');
}

/**
 * Validates and normalizes a model's JSON answer. Returns `null` when the
 * essentials (title, ingredients, instructions) are missing — the caller
 * treats that as a failed generation, not a rendering problem.
 */
export function parseRecipeJson(text: string): RecipeJson | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof value !== 'object' || value === null) return null;

  const record = value as Record<string, unknown>;
  const title = typeof record.title === 'string' ? singleLine(record.title) : '';
  const ingredients = asStringList(record.ingredients).map(line => line.replace(/^[-•]\s*/, ''));
  const instructions = asStringList(record.instructions).map(stripStepNumbering);
  // Never silently drop a malformed ingredient or action from a partial result.
  if (!title || !Array.isArray(record.ingredients) || !Array.isArray(record.instructions) ||
      !ingredients.length || ingredients.length !== record.ingredients.length || ingredients.some(line => !line) ||
      !instructions.length || instructions.length !== record.instructions.length || instructions.some(line => !line)) {
    return null;
  }

  const preparationTime = record.preparation_time;
  if (preparationTime !== undefined && (typeof preparationTime !== 'number' ||
      !Number.isSafeInteger(preparationTime) || preparationTime < 1 || preparationTime > MAX_PREP_MINUTES)) {
    return null;
  }
  const level = typeof record.difficulty === 'string' ? record.difficulty.trim() : '';
  const difficulty = Object.prototype.hasOwnProperty.call(DIFFICULTY_HE_TO_ENUM, level)
    ? DIFFICULTY_HE_TO_ENUM[level] : undefined;
  const categoryList = asStringList(record.categories);
  const tips = asStringList(record.tips);
  // Keep accepting legacy answers without optional fields, but don't lose
  // a malformed entry from a list that the provider did supply.
  if (record.categories !== undefined && (!Array.isArray(record.categories) || categoryList.length !== record.categories.length)) return null;
  if (record.tips !== undefined && (!Array.isArray(record.tips) || tips.length !== record.tips.length)) return null;
  const categories = categoryList.flatMap(item => item.split(',').map(s => s.trim()).filter(Boolean));

  return {
    title,
    categories: Array.from(new Set(categories)).slice(0, MAX_CATEGORIES),
    ingredients,
    instructions,
    preparationTime,
    difficulty,
    tips
  };
}

/**
 * The canonical channel message for an AI-authored recipe: `formatRecipeText`
 * over the structured fields (numbered steps), plus a trailing tips section —
 * which `parseRecipeMessage` deliberately keeps out of `instructions`.
 */
export function recipeJsonToChannelText(recipe: RecipeJson): string {
  const text = formatRecipeText({
    title: recipe.title,
    categories: recipe.categories,
    ingredients: recipe.ingredients,
    instructions: recipe.instructions.map((step, index) => `${index + 1}. ${step}`).join('\n'),
    preparationTime: recipe.preparationTime,
    difficulty: recipe.difficulty
  });

  if (recipe.tips.length === 0) return text;
  return `${text}\n\n${LABEL_TIPS}\n${recipe.tips.map((tip) => `- ${tip}`).join('\n')}`;
}
