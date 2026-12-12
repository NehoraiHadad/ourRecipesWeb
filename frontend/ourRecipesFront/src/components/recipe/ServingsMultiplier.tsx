/**
 * The 1X / 2X control that scales the ingredient quantities
 * (STRUCTURE_REFACTOR_TASKS.md §D1). Half-step increments, clamped to
 * 0.5X–4X; the scaling itself lives in `lib/recipes/servingsScale`.
 */
import React from 'react';
import KitchenTools from './KitchenTools';

export const MIN_MULTIPLIER = 0.5;
export const MAX_MULTIPLIER = 4;

interface ServingsMultiplierProps {
  value: number;
  servings?: number | null;
  onChange: (value: number) => void;
}

const ServingsMultiplier: React.FC<ServingsMultiplierProps> = ({ value, onChange, servings }) => {
  const adjust = (delta: number) => {
    const next = Math.round((value + delta) * 2) / 2;
    onChange(Math.min(Math.max(next, MIN_MULTIPLIER), MAX_MULTIPLIER));
  };

  const buttonClass = `text-primary-900 hover:bg-primary-50/50
    w-11 h-11 rounded-full flex items-center justify-center
    motion-safe:transition-transform motion-safe:active:scale-95 relative
    focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-900
    disabled:opacity-40 disabled:cursor-not-allowed`;

  return (
    <>
    <div
      className="inline-flex items-center gap-0.5 bg-white
                 border border-primary-200 rounded-full shadow-sm"
    >
      <button
        type="button"
        onClick={() => adjust(-0.5)}
        className={buttonClass}
        disabled={value <= MIN_MULTIPLIER}
        title="הקטן כמויות"
      >
        <svg aria-hidden="true" className="w-3 h-3 sm:w-4 sm:h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
          <line x1="7" y1="12" x2="17" y2="12" strokeLinecap="round" />
        </svg>
      </button>
      <div aria-live="polite" className="min-w-16 text-center font-medium text-primary-900 text-sm tabular-nums">
        {servings ? `${Number((servings * value).toFixed(2))} מנות` : `${Number(value.toFixed(3))}X`}
      </div>
      <button
        type="button"
        onClick={() => adjust(0.5)}
        className={buttonClass}
        disabled={value >= MAX_MULTIPLIER}
        title="הגדל כמויות"
      >
        <svg aria-hidden="true" className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
          <line x1="12" y1="7" x2="12" y2="17" strokeLinecap="round" />
          <line x1="7" y1="12" x2="17" y2="12" strokeLinecap="round" />
        </svg>
      </button>
    </div>
    <KitchenTools value={value} onChange={onChange} min={MIN_MULTIPLIER} max={MAX_MULTIPLIER} />
    </>
  );
};

export default ServingsMultiplier;
