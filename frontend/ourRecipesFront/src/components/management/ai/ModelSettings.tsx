import type { Choice, Dashboard, Model, Settings, TaskInfo } from '@/lib/ai/control/types';

export const field = 'min-h-11 w-full min-w-0 rounded-lg border border-secondary-300 bg-white px-2 text-base text-secondary-900 disabled:bg-secondary-50 disabled:text-secondary-600';

export function modelName(models: Model[], id: string) {
  const model = models.find(item => item.id === id);
  return model ? (model.provider === 'kie' ? 'KIE' : 'Google') + ' · ' + model.label : id;
}

export function ModelSelect({ models, options, value, label, onChange, optional = false }: {
  models: Model[]; options: string[]; value: string; label: string;
  onChange: (value: string) => void; optional?: boolean;
}) {
  const choices = value && !options.includes(value) ? [value, ...options] : options;
  return (
    <select className={field} dir="ltr" value={value} aria-label={label} disabled={!choices.length}
      onChange={event => onChange(event.target.value)}>
      {optional && <option value="" dir="rtl">ללא גיבוי</option>}
      {choices.map(id => {
        const available = models.find(item => item.id === id)?.available;
        return <option key={id} value={id} disabled={!available || !options.includes(id)}>
          {modelName(models, id)}{!available && ' (לא זמין)'}
        </option>;
      })}
    </select>
  );
}

function fallbackOptions(task: TaskInfo, primary: string, models: Model[]) {
  const provider = models.find(item => item.id === primary)?.provider;
  return task.fallbackOptions.filter(id => id !== primary &&
    (task.id !== 'menu_agent' || models.find(item => item.id === id)?.provider !== provider));
}

export default function ModelSettings({ dashboard, overrides, change }: {
  dashboard: Dashboard; overrides: Settings['overrides']; change: (task: TaskInfo, choice?: Choice) => void;
}) {
  const { tasks, models } = dashboard;
  return (
    <section aria-label="בחירת מודלים">
      <h2 className="text-lg">מודלים לפי פעולה</h2>
      <p className="mt-1 text-sm text-secondary-700">הבחירה חלה על כל המשתמשים מהבקשה הבאה. במקרה של תקלה, תוכן הבקשה עשוי להישלח גם למודל הגיבוי.</p>
      <div className="mt-5 divide-y divide-secondary-200">
        {tasks.map(task => {
          const override = overrides[task.id];
          const choice = override ?? task.defaults;
          const { primary, fallback } = choice;
          const ids = [primary, fallback];
          const missing = ids.some(id => id && !models.find(item => item.id === id)?.available
            && dashboard.discovery?.lifecycle[id]?.status !== 'retired');
          const supportChanged = ids.some(id => id && dashboard.discovery?.lifecycle[id]
            && dashboard.discovery.lifecycle[id].status !== 'active');
          return (
            <section key={task.id} className="grid items-center gap-3 py-4 md:grid-cols-[1.2fr_2fr_2fr]">
              <div className="flex flex-wrap items-center justify-between gap-x-3 md:block">
                <h3 className="font-semibold">{task.label}</h3>
                {override ? <button type="button" className="min-h-10 text-sm font-medium text-primary-900 underline underline-offset-4"
                  aria-label={'חזרה לברירת המחדל של ' + task.label} onClick={() => change(task)}>
                  חזרה לברירת המחדל
                </button> : <span className="text-sm text-secondary-600">ברירת המחדל בשרת</span>}
              </div>
              <label className="grid min-w-0 gap-1 text-sm text-secondary-700">
                מודל ראשי
                <ModelSelect label={'מודל ראשי · ' + task.label} options={task.primaryOptions} value={primary} models={models}
                  onChange={id => {
                    const valid = fallback && fallbackOptions(task, id, models).includes(fallback)
                      && models.some(model => model.id === fallback && model.available);
                    change(task, { primary: id, fallback: valid ? fallback : null });
                  }} />
              </label>
              <label className="grid min-w-0 gap-1 text-sm text-secondary-700">
                {task.id === 'menu_agent' ? 'גיבוי מספק אחר' : 'מודל גיבוי'}
                <ModelSelect label={'מודל גיבוי · ' + task.label} options={fallbackOptions(task, primary, models)}
                  value={fallback ?? ''} models={models} optional
                  onChange={id => change(task, { primary, fallback: id || null })} />
              </label>
              {task.id === 'menu_agent' && [primary, fallback].some(id => id?.startsWith('kie:')) &&
                <p className="text-sm text-secondary-700 md:col-start-2 md:col-span-2">
                  התמיכה של KIE בכלי תכנון מוגבלת. לתכנון תפריט מומלץ לבחור בחיבור ישיר ל־Google אם הוא זמין.
                </p>}
              {task.id === 'transcribe' && <p className="text-sm text-secondary-700 md:col-start-2 md:col-span-2">
                הצילום יישלח רק למודל הנבחר, בלי מעבר לספק נוסף.
              </p>}
              {supportChanged && <p className="text-sm text-amber-900 md:col-start-2 md:col-span-2">
                התמיכה באחד המודלים השתנתה. לפני השמירה בדקו את החלופות בקטלוג.
              </p>}
              {missing && <p className="text-sm text-amber-900 md:col-start-2 md:col-span-2">
                חסר חיבור לאחד המודלים שנבחרו. בדקו את הגדרות הספק בשרת.
              </p>}
            </section>
          );
        })}
      </div>
    </section>
  );
}
