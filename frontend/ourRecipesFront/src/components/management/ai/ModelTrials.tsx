import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import type { Dashboard, Trial } from '@/lib/ai/control/types';
import { AI_TIMEOUT, aiErrorMessage } from '@/services/aiFeedback';
import { apiService } from '@/services/apiService';
import { money } from './Usage';
import { field, modelName, ModelSelect } from './ModelSettings';

const sample = 'לביבות בטטה ל־4 סועדים. מועכים שתי בטטות מבושלות, מערבבים עם ביצה, שלוש כפות קמח וקורט מלח. יוצרים שמונה לביבות ואופים על נייר אפייה ב־200 מעלות במשך 20 דקות. הופכים באמצע האפייה.';

export default function ModelTrials({ dashboard, onComplete, onBusy }: {
  dashboard: Dashboard; onComplete: () => void; onBusy: (busy: boolean) => void;
}) {
  const { models } = dashboard;
  const task = dashboard.tasks.find(item => item.id === 'reformat');
  const ids = task?.primaryOptions.filter(id => models.find(item => item.id === id)?.available) ?? [];
  const current = dashboard.overrides.reformat ?? task?.defaults;
  const initial = current && ids.includes(current.primary) ? current.primary : ids[0];
  const [selectedA, setFirst] = useState(initial);
  const [selectedB, setSecond] = useState(ids.find(id => id !== initial));
  // The catalog can change without closing the comparison screen.
  const first = ids.includes(selectedA) ? selectedA : initial;
  const second = selectedB && ids.includes(selectedB) && selectedB !== first
    ? selectedB : ids.find(id => id !== first);
  const [text, setText] = useState(sample);
  const [results, setResults] = useState<Trial[]>([]);
  const [error, setError] = useState('');
  const [pending, setPending] = useState<'connection' | 'comparison' | null>(null);

  async function run(compare: boolean) {
    if (pending || !first || (compare && (!second || first === second || !text.trim() || text.trim().length > 12000))) return;
    onBusy(true);
    setPending(compare ? 'comparison' : 'connection');
    clear();
    try {
      const response = await apiService.post<{ data: { results: Trial[] } }>('/api/manage/ai/test',
        compare ? { models: [first, second], text: text.trim() } : { models: [first] }, { timeout: AI_TIMEOUT.text });
      if (!response.data.results?.length) throw new Error('Missing trial results');
      setResults(response.data.results);
      onComplete();
    } catch (reason) {
      setError(aiErrorMessage(reason, 'הבדיקה נכשלה. בדקו את החיבור ונסו שוב.'));
    } finally {
      setPending(null);
      onBusy(false);
    }
  }

  function clear() {
    setResults([]);
    setError('');
  }

  if (!ids.length) return <p role="status">אין מודלים זמינים לסידור מתכון. יש להגדיר חיבור לספק בשרת.</p>;

  return (
    <section aria-label="בדיקת מודלים">
      <h2 className="text-lg">בדיקה והשוואה לסידור מתכון</h2>
      <p className="mt-1 text-sm text-secondary-700">הבדיקות מפעילות מודלים אמיתיים ועשויות לעלות כסף. הן לא משנות את ההגדרות או את ספר המתכונים.</p>
      <fieldset disabled={!!pending} className="mt-5 min-w-0 space-y-5">
        <div className="flex flex-wrap items-end gap-3">
          <label className="grid min-w-0 flex-1 basis-52 gap-1 text-sm">מודל א׳
            <ModelSelect label="מודל א׳" models={models} options={ids} value={first}
              onChange={id => { if (second === id) setSecond(first); setFirst(id); clear(); }} />
          </label>
          <Button variant="secondary" type="button" onClick={() => run(false)}
            isLoading={pending === 'connection'}>בדיקת חיבור למודל א׳</Button>
        </div>
        <p className="text-sm text-secondary-600">בדיקת החיבור שולחת מתכון לדוגמה למודל א׳ בלבד.</p>
        {second ? <div className="space-y-4 border-t pt-4">
          <label className="grid min-w-0 gap-1 text-sm">מודל ב׳
            <ModelSelect label="מודל ב׳" models={models} options={ids.filter(id => id !== first)} value={second}
              onChange={id => { setSecond(id); clear(); }} />
          </label>
          <label className="grid gap-2 text-sm">מתכון להשוואה
            <textarea className={field + ' p-3 leading-7'} rows={4} value={text}
              onChange={event => { setText(event.target.value); clear(); }} />
          </label>
          <p className="text-sm text-secondary-700">המתכון יישלח לשני המודלים באותו נוסח. הסירו פרטים אישיים לפני השליחה.</p>
          {text.trim().length > 12000 && <p role="alert">אפשר להשוות מתכון באורך עד 12,000 תווים.</p>}
          <Button type="button" disabled={!text.trim() || text.trim().length > 12000}
            isLoading={pending === 'comparison'} onClick={() => run(true)}>השוואת שני המודלים</Button>
        </div> : <p>להשוואה נדרשים שני מודלים זמינים.</p>}
      </fieldset>
      {pending && <p role="status" className="mt-4">{pending === 'connection' ? 'בודקים את החיבור…' : 'ממתינים לשתי התשובות…'}</p>}
      {error && <p role="alert" className="mt-4 text-red-700">{error}</p>}
      {results.length === 2 && <p className="mt-5 rounded-xl bg-primary-50 p-3 text-sm leading-6">
        בהשוואת האיכות בדקו אם הכמויות, הטמפרטורות וסדר ההכנה נשמרו, אם העברית ברורה ואם נוספו פרטים שלא היו במקור.
        הדירוג אישי, נשאר במסך הזה ומתאפס בבדיקה הבאה. אומדן העלות מבוסס על התעריף השמור כעת.
      </p>}
      {!!results.length && <div aria-live="polite" className={'mt-6 grid gap-4 ' + (results.length > 1 ? 'md:grid-cols-2' : '')}>
        {results.map(trial => (
          <article className="min-w-0 rounded-xl bg-secondary-50 p-4 [overflow-wrap:anywhere]" key={trial.model}>
            <h3><bdi>{modelName(models, trial.model)}</bdi></h3>
            <p className={'mt-2 font-medium ' + (trial.error ? 'text-red-700' : 'text-primary-900')}>
              {trial.error || 'הבדיקה הצליחה'} · {(trial.durationMs / 1000).toFixed(2)} שניות
            </p>
            <p className="mt-1 text-sm text-secondary-700">עלות משוערת לניסיון · {dashboard.prices[trial.model] == null
              ? 'אין תעריף' : <bdi>{money(dashboard.prices[trial.model] / 1000)}</bdi>}</p>
            {trial.output && <p className="mt-4 whitespace-pre-wrap leading-7">{trial.output}</p>}
            {results.length === 2 && trial.output && <label className="mt-4 grid gap-1 text-sm">
              דירוג איכות אישי
              <select className={field} defaultValue="" aria-label={'דירוג איכות אישי · ' + modelName(models, trial.model)}>
                <option value="">ללא דירוג</option>
                {['חלשה', 'דורשת תיקונים', 'סבירה', 'טובה', 'מצוינת'].map((label, i) =>
                  <option value={i + 1} key={label}>{i + 1} · {label}</option>)}
              </select>
            </label>}
          </article>
        ))}
      </div>}
    </section>
  );
}
