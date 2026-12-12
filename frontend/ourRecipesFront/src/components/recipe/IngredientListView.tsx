/**
 * The ingredients list, rendered straight from the structured field
 * (STRUCTURE_REFACTOR_TASKS.md §D1) — no text is re-parsed in the browser.
 * Quantity + unit get their own span so the servings multiplier is visible at
 * a glance; tapping a line crosses it off while cooking.
 */
import React, { useEffect, useState } from 'react';
import styles from './Cooking.module.css';
import { quantityAsNumber } from '@/lib/recipes/ingredientParser';
import type { StructuredIngredient } from '@/lib/serializers/recipeTypes';
import { scaleIngredientForDisplay } from '@/lib/recipes/servingsScale';

interface IngredientListViewProps {
  ingredients: StructuredIngredient[];
  /** Servings multiplier; 1 leaves every quantity exactly as written. */
  multiplier?: number;
  storageKey: string;
}

const IngredientListView: React.FC<IngredientListViewProps> = ({
  ingredients, storageKey,
  multiplier = 1
}) => {
  const [checked, setChecked] = useState<boolean[]>([]);

  useEffect(() => {
    try {
      const restored = JSON.parse(sessionStorage.getItem(storageKey) || '[]');
      if (Array.isArray(restored) && restored.length === ingredients.length) {
        setChecked(restored.map(value => value === true));
        return;
      }
    } catch { /* Private browsing may disable session storage. */ }
    setChecked([]);
  }, [storageKey, ingredients.length]);

  if (ingredients.length === 0) return null;

  const update = (index?: number) => {
    const next = ingredients.map((_, i) =>
      index === undefined ? false : i === index ? !checked[i] : Boolean(checked[i]));
    setChecked(next);
    try {
      if (next.some(Boolean)) sessionStorage.setItem(storageKey, JSON.stringify(next));
      else sessionStorage.removeItem(storageKey);
    } catch { /* The checklist still works in memory. */ }
  };

  const count = checked.filter(Boolean).length;
  return (
    <>
      <div className="flex items-center justify-between gap-1 text-sm text-secondary-700">
        <span role="status" className="leading-10">{count} מתוך {ingredients.length} סומנו</span>
        {count > 0 && <button type="button" className="min-h-11 underline text-primary-900" onClick={() => update()}>איפוס סימונים</button>}
      </div>
      <ul className="divide-y divide-secondary-100">
        {ingredients.map((ingredient, index) => {
          const { measure, name, note } = scaleIngredientForDisplay(ingredient, multiplier);
          const isChecked = Boolean(checked[index]);

          return (
            <li key={index}>
              <button
                type="button"
                aria-pressed={isChecked}
                onClick={() => update(index)}
                className="w-full min-h-11 text-right cursor-pointer hover:bg-primary-50 py-2 px-1 rounded-md motion-safe:transition-colors duration-150"
              >
                <span className="flex items-start gap-2.5">
                  <span aria-hidden="true" className={'mt-0.5 grid place-items-center shrink-0 w-5 h-5 rounded-md border ' +
                    (isChecked ? 'border-primary-900 bg-primary-900' : 'border-secondary-500')}>
                    {isChecked && <svg className={styles.mark} width="16" height="16" viewBox="0 0 16 16"
                      fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M2 8.5 6 12 14 4" />
                    </svg>}
                  </span>
                  <span className={'min-w-0 break-words ' + (isChecked ? 'line-through text-secondary-700' : '')}>
                    {measure && (
                      <span
                        className={multiplier !== 1 && quantityAsNumber(ingredient) !== null ? 'text-primary-900 font-semibold' : 'font-medium'}
                      >
                        {measure}{' '}
                      </span>
                    )}
                    {name}
                    {multiplier !== 1 && ingredient.quantity && quantityAsNumber(ingredient) === null &&
                      <small className="mx-1 text-secondary-700">(כמות מקורית)</small>}
                    {note && <span className="text-gray-600"> ({note})</span>}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
};

export default IngredientListView;
