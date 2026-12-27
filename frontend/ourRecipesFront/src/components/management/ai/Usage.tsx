import { useState } from 'react';
import type { Dashboard } from '@/lib/ai/control/types';
import { Button } from '@/components/ui/Button';
import { field, modelName } from './ModelSettings';

const usd = new Intl.NumberFormat('en-US', {
  style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 6
});
export const money = (value: number) => value > 0 && value < 0.000001 ? '< $0.000001' : usd.format(value);

export type Rates = Record<string, string>;
export function invalidRate(value: string) {
  return !!value.trim() && (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(value.trim()) || Number(value) > 100000);
}

export default function Usage({ dashboard, rates, onPrice, refresh, loading }: {
  dashboard: Dashboard; rates: Rates; onPrice: (id: string, value: string) => void;
  refresh: () => void; loading: boolean;
}) {
  const [trials, setTrials] = useState(false);
  const metrics = dashboard.metrics.filter(row => row.trial === trials);
  const attempts = metrics.reduce((sum, row) => sum + row.attempts, 0);
  const successes = metrics.reduce((sum, row) => sum + row.successes, 0);
  const priced = metrics.filter(row => row.costUsd !== null);
  const estimate = priced.reduce((sum, row) => sum + (row.costUsd ?? 0), 0);
  const missing = priced.length !== metrics.length;
  const duration = metrics.reduce((sum, row) => sum + row.averageMs * row.attempts, 0);
  return (
    <section aria-label="שימוש ועלויות">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg">30 הימים האחרונים <bdi className="text-sm font-normal text-secondary-600">(UTC)</bdi></h2>
        <Button variant="secondary" size="sm" isLoading={loading} onClick={refresh}>רענון נתונים</Button>
      </div>
      <div className="my-4 flex gap-1">
        {['שימוש באתר', 'בדיקות'].map((label, i) =>
          <button key={label} type="button" aria-pressed={trials === !!i} onClick={() => setTrials(!!i)}
            className="min-h-11 rounded-lg px-4 font-medium aria-pressed:bg-primary-50 aria-pressed:text-primary-900">{label}</button>)}
      </div>
      {attempts > 0 ? <>
        <dl className="grid grid-cols-2 gap-4 rounded-xl bg-primary-50 p-4 sm:grid-cols-4">
          {[
            ['ניסיונות', attempts.toLocaleString('he-IL')],
            ['הצלחה', Math.round(100 * successes / attempts) + '%'],
            ['זמן ממוצע', (duration / attempts / 1000).toFixed(2) + ' שנ׳'],
            [missing && priced.length ? 'אומדן חלקי' : 'עלות משוערת', priced.length ? money(estimate) : 'אין תעריף']
          ].map(([title, value]) => <div key={title}><dt className="text-sm">{title}</dt>
            <dd className="mt-1 font-semibold text-primary-900 tabular-nums sm:text-lg"><bdi>{value}</bdi></dd></div>)}
        </dl>
        {missing && <p className="mt-3 text-sm text-amber-900">ניסיונות ללא תעריף אינם נכללים באומדן.</p>}
        <ul className="mt-3 divide-y">
          {metrics.map(row => (
            <li key={row.task + ':' + row.model} className="grid gap-1 py-3 md:grid-cols-[2fr_1fr_1fr_1fr] md:items-center">
              <div className="min-w-0 [overflow-wrap:anywhere]">
                <strong>{dashboard.tasks.find(item => item.id === row.task)?.label ?? row.task}</strong>
                <p className="text-sm text-secondary-600"><bdi>{modelName(dashboard.models, row.model)}</bdi></p>
              </div>
              <span>{row.successes} הצלחות מתוך {row.attempts}</span>
              <span>{(row.averageMs / 1000).toFixed(2)} שנ׳ בממוצע</span>
              <span>{row.costUsd === null ? 'אין תעריף' : <bdi>{money(row.costUsd)}</bdi>}</span>
            </li>
          ))}
        </ul>
      </> : <p className="rounded-lg bg-secondary-50 p-4">עדיין אין נתונים לתקופה זו.</p>}
      <p className="mt-3 text-sm leading-6 text-secondary-700">כל ניסיון של מודל נספר בנפרד, כולל גיבויים וכשלים. בתפריטים נספרים שלב התכנון ושלב הגיבוש הסופי בנפרד. העלות מחושבת לפי התעריפים השמורים כעת ויכולה להיות שונה מהחיוב בפועל.</p>
      <h3 className="mt-6 border-t pt-5 text-lg">תעריפים לאומדן עלויות</h3>
      <p className="mt-1 text-sm text-secondary-700">הזינו מחיר בדולרים לכל 1,000 ניסיונות. השאירו שדה ריק כשהמחיר לא ידוע.</p>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        {dashboard.models.map(model => {
          const value = rates[model.id] ?? '';
          const invalid = invalidRate(value);
          return <label key={model.id} className="grid min-w-0 gap-1 text-sm">
            <bdi className="[overflow-wrap:anywhere]">{modelName(dashboard.models, model.id)}</bdi>
            <input dir="ltr" className={field} inputMode="decimal" value={value} aria-invalid={invalid}
              onChange={event => onPrice(model.id, event.target.value)} />
            {invalid && <span className="text-red-700">הזינו מספר בין 0 ל־100,000 עם נקודה עשרונית.</span>}
          </label>;
        })}
      </div>
    </section>
  );
}
