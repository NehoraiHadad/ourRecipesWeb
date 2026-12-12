import type { MealRecipe } from '@/types';

export function minutesAt(time?: string) {
  const match = /^([01]\d|2[0-3]):([0-5]\d)(?::00)?$/.exec(time || '');
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

export function clockLabel(minutes: number) {
  const day = Math.floor(minutes / 1440);
  const local = minutes - day * 1440;
  const clock = [Math.floor(local / 60), local % 60].map(part => String(part).padStart(2, '0')).join(':');
  return clock + (day === 0 ? '' : day === -1 ? ' · יום קודם' : ' · ' + -day + ' ימים קודם');
}

function recordedMinutes(course: MealRecipe) {
  const prep = course.recipe?.preparation_time;
  const cook = course.recipe?.cooking_time;
  if (!prep || !Number.isSafeInteger(prep) || prep < 0) return null;
  // Imported recipes may have separate prep and cooking times. The recipe
  // parser supplies only the time until serving for newer single-time rows.
  if (cook == null) return prep;
  return Number.isSafeInteger(cook) && cook >= 0 ? prep + cook : null;
}

export const courseKey = (course: MealRecipe) => course.id + '/' + course.recipe_id;

export function cookingTimeline(courses: MealRecipe[], time: string, edits: Record<string, string>) {
  const end = minutesAt(time);
  const entries = courses.map(course => {
    const manual = edits[courseKey(course)]?.trim();
    const recorded = recordedMinutes(course);
    const minutes = manual ? Number(manual) : recorded;
    const valid = minutes && Number.isSafeInteger(minutes) && minutes > 0;
    return {
      course, recorded, manual: !!manual, minutes: valid ? minutes : null,
      start: valid && end !== null ? end - minutes : null
    };
  });
  const ordered = entries.filter(item => item.minutes !== null)
    .sort((a, b) => (b.minutes ?? 0) - (a.minutes ?? 0));
  return { entries, ordered, unknown: entries.filter(item => item.minutes === null), end };
}
