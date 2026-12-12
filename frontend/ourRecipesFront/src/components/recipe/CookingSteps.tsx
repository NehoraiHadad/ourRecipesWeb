import { instructionText } from '@/lib/recipes/instructionText';
import { quantitiesForStep, stepDuration } from '@/lib/recipes/cookingDetails';
import type { SerializedRecipe } from '@/lib/serializers/recipeTypes';
import StepTimer from './StepTimer';
import { useEffect, useRef, useState } from 'react';
import { useScreenWakeLock } from '@/hooks/useScreenWakeLock';
import { Button } from '../ui/Button';
import styles from './Cooking.module.css';

interface Props {
  lines: string[];
  recipe?: Pick<SerializedRecipe, 'id' | 'title' | 'telegram_id' | 'ingredients'>;
  multiplier?: number;
  step: number;
  onStep: (index: number) => void;
}

export default function CookingSteps({ lines, step, onStep, recipe, multiplier = 1 }: Props) {
  const [cooking, setCooking] = useState(false);
  const [finished, setFinished] = useState(false);
  const wakeLock = useScreenWakeLock(cooking);
  const measures = cooking && recipe ? quantitiesForStep(lines, step, recipe.ingredients, multiplier) : [];
  const duration = cooking ? stepDuration(lines[step]) : undefined;
  const last = step + 1 === lines.length;
  const panel = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (cooking) {
      panel.current?.focus({ preventScroll: true });
      panel.current?.scrollIntoView?.({ block: 'start' });
    } else if (finished) toggle.current?.focus();
  }, [cooking, finished]);

  function open(index: number) {
    onStep(index);
    setCooking(true);
    setFinished(false);
  }

  return (
    <section aria-label="הוראות הכנה" className="mt-5">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <h3 className="font-medium text-lg text-[#285b50]">הוראות הכנה</h3>
        <Button ref={toggle} variant="secondary" className="bg-primary-50 text-primary-900 border-primary-100" aria-pressed={cooking}
          onClick={() => cooking ? setCooking(false) : open(step)}>
          {cooking ? 'כל השלבים' : 'מצב בישול לפי שלבים'}
        </Button>
      </div>
      {cooking ? (
        <div ref={panel} tabIndex={-1} className="p-4 bg-primary-50 rounded-2xl border border-primary-100 focus-visible:outline-primary-900">
          <div className="overflow-hidden h-1.5 mb-4 rounded-full bg-primary-200" aria-hidden="true">
            <div className={styles.progress + ' h-full bg-primary-900 origin-right rounded-full'}
              style={{ transform: 'scaleX(' + (step + 1) / lines.length + ')' }} />
          </div>
          <div aria-live="polite" aria-atomic="true">
            <p className="text-primary-900 font-medium tabular-nums">שלב {step + 1} מתוך {lines.length}</p>
            <p key={step} className={styles.step + ' py-4 text-2xl leading-relaxed break-words'}>{instructionText(lines[step])}</p>
          </div>
          {measures.length > 0 && (
            <div className="mb-4 border-t border-primary-200 pt-2 text-sm text-primary-900">
              <p className="mb-1 font-medium">{multiplier === 1 ? 'כמויות מרשימת המצרכים' : 'כמויות מותאמות מרשימת המצרכים'}</p>
              <ul className="space-y-1">
                {measures.map(({name, measure}) => (
                  <li key={name} className="flex flex-wrap justify-between gap-x-2">
                    <span className="break-words min-w-0">{name}</span>
                    <bdi className="font-medium">{measure}</bdi>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {recipe && duration && <StepTimer key={step} recipe={recipe} step={step} line={lines[step]} duration={duration} />}
          <div className="flex flex-wrap justify-between gap-2">
            <Button variant="secondary" disabled={step === 0} onClick={() => onStep(step - 1)}>הקודם</Button>
            {last
              ? <Button onClick={() => { onStep(0); setCooking(false); setFinished(true); }}>סיום הבישול</Button>
              : <Button onClick={() => onStep(step + 1)}>הבא</Button>}
          </div>
          {wakeLock.failed && <p role="status">לא ניתן להשאיר את המסך פעיל במכשיר זה.</p>}
          {wakeLock.active && <p className="text-sm mt-3 text-secondary-700">המסך יישאר פעיל במצב בישול</p>}
        </div>
      ) : (
        <>
          {finished && step === 0 && <p role="status" className={styles.step + ' text-primary-900 font-medium'}>הבישול הסתיים. בתיאבון!</p>}
          {step > 0 && (
            <div className="flex flex-wrap justify-between gap-2 items-center text-sm text-primary-900">
              <button type="button" className="min-h-11 underline underline-offset-4 font-medium"
                onClick={() => open(step)}>המשך משלב {step + 1}</button>
              <button type="button" className="min-h-11" onClick={() => open(0)}>התחלה מחדש</button>
            </div>
          )}
          <ol className="space-y-1">
            {lines.map((line, index) => (
              <li key={index}>
                <button type="button" aria-current={step > 0 && step === index ? 'step' : undefined}
                  onClick={() => open(index)}
                  className="flex items-start min-h-11 w-full gap-3 py-2 rounded-lg hover:bg-primary-50 focus-visible:outline-primary-900 text-right">
                  <span className="rounded-full bg-primary-50 text-primary-900 font-medium min-w-7 px-1 text-sm text-center leading-7">
                    <span className="sr-only">פתיחת שלב </span>{index + 1}
                  </span>
                  <span className="min-w-0 break-words leading-7">{instructionText(line)}</span>
                </button>
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  );
}
