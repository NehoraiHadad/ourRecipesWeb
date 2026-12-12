import React, { useState } from 'react';
import type { MealRecipe, MenuMeal } from '@/types';
import { clockLabel, cookingTimeline, courseKey, minutesAt } from './timelineMath';
import styles from './Menu.module.css';

type Props = { meal: MenuMeal; onOpenRecipe: (id: number) => void };

export default function CookingTimeline({ meal, onOpenRecipe }: Props) {
  const saved = minutesAt(meal.meal_time);
  const [time, setTime] = useState(saved === null ? '' : clockLabel(saved));
  const [edits, setEdits] = useState<Record<string, string>>({});
  const { entries, ordered, unknown, end } = cookingTimeline(meal.recipes, time, edits);

  function recipeButton(course: MealRecipe) {
    const id = course.recipe?.telegram_id;
    const title = course.recipe?.title || 'מתכון ללא שם';
    return id ? (
      <button type="button" onClick={() => onOpenRecipe(id)} className="text-right py-2 text-primary-900 underline underline-offset-4">
        {title}
      </button>
    ) : <span>{title}</span>;
  }

  return (
    <details className="mb-4 border-y border-secondary-200">
      <summary className="cursor-pointer min-h-11 py-3 text-primary-900 font-medium">
        תכנון זמני הבישול {end !== null && <span className="font-normal">· הגשה ב־<bdi>{time}</bdi></span>}
      </summary>
      <div className={styles.arrive + ' pb-4'}>
        <label className="flex flex-wrap items-center gap-3">
          שעת הגשה רצויה
          <input type="time" className="min-h-11 px-3 rounded-lg border bg-white" dir="ltr"
            value={time} onChange={event => setTime(event.target.value)} />
        </label>
        <p className="text-sm text-secondary-700 mt-2">
          התכנון מניח שאפשר להכין את המנות במקביל. בדקו מראש זמני מנוחה וזמינות תנור.
          השינויים כאן זמניים ולא ישנו את התפריט.
        </p>
        <p role="status" className="text-sm text-primary-900 my-3">
          {!ordered.length ? 'כדי לתכנן, הזינו משך כולל למנה אחת לפחות.' : end === null
            ? 'בחרו שעה כדי לראות מתי להתחיל.'
            : 'תחילת ההכנה לפי הזמנים הידועים · ' + clockLabel(end - (ordered[0].minutes ?? 0))}
        </p>
        {!!ordered.length && <ol className="border-s-2 border-primary-200 ps-3">
          {ordered.map(({ course, minutes, start, manual }) => (
            <li key={courseKey(course)} className="flex flex-wrap gap-x-3 items-center border-b border-secondary-100 py-1">
              <span className="min-w-16 font-medium tabular-nums">
                {start !== null ? <bdi>{clockLabel(start)}</bdi> : minutes + ' דק׳ לפני ההגשה'}
              </span>
              {recipeButton(course)}
              {start !== null && <span className="text-sm text-secondary-700">{minutes} דק׳{manual && ' · ידני'}</span>}
            </li>
          ))}
          {end !== null && <li className="py-3 font-medium text-primary-900"><bdi>{time}</bdi> · הגשה</li>}
        </ol>}
        {!!unknown.length && <div className="text-sm mt-3">
          <p className="font-medium">ללא זמן כולל · לא שובצו בלוח</p>
          {unknown.map(({ course }) => (
            <div key={courseKey(course)}>
              {recipeButton(course)}
              {Number(course.recipe?.cooking_time) > 0 && ' · ' + course.recipe?.cooking_time + ' דק׳ בישול בלבד'}
            </div>
          ))}
        </div>}
        <details className="mt-2 text-sm">
          <summary className="cursor-pointer text-primary-900 min-h-11 py-3">השלמה ועריכה של זמני המנות</summary>
          <p className="text-secondary-700 mb-2">הזינו דקות מהתחלת ההכנה ועד להגשה. מחיקת הערך תחזיר את הזמן המקורי.</p>
          {entries.map(({ course, recorded, manual, minutes }) => {
            const key = courseKey(course);
            const invalid = manual && minutes === null;
            return (
              <div key={key}>
                <label className="flex gap-2 items-center justify-between py-1">
                  <span>{course.recipe?.title || 'מתכון ללא שם'} · דקות</span>
                  <input inputMode="numeric" type="number" min={1} step={1} aria-invalid={invalid}
                    placeholder={recorded ? String(recorded) : 'חסר'} value={edits[key] ?? ''}
                    onChange={event => setEdits({ ...edits, [key]: event.target.value })}
                    className="w-24 min-h-11 px-2 bg-white border rounded-lg text-base" />
                </label>
                {invalid && <p role="alert" className="text-red-700">הזינו מספר דקות שלם וחיובי.</p>}
              </div>
            );
          })}
        </details>
      </div>
    </details>
  );
}
