import type { Dashboard, Lifecycle } from '@/lib/ai/control/types';

const statusLabel = {
  scheduled: 'המועד המוקדם לסיום התמיכה',
  retired: 'התמיכה הסתיימה',
  deprecated: 'הספק ממליץ לעבור למודל אחר',
  redirected: 'הספק מפנה את הבקשות למודל אחר',
  active: 'פעיל, לא פורסם מועד לסיום התמיכה'
};

export function SupportNotice({ id, info, inspect }: {
  id: string; info: Lifecycle; inspect: (id: string) => void;
}) {
  return (
    <div className="text-sm leading-6 [overflow-wrap:anywhere]">
      <bdi className="font-semibold">{id}</bdi> · {statusLabel[info.status]}
      {info.date && <> · <bdi>{info.date}</bdi></>}
      {info.source.startsWith('https://') && <a href={info.source} target="_blank" rel="noopener noreferrer"
        className="mx-2 inline-block underline underline-offset-4">הודעת הספק</a>}
      {info.replacement && <button type="button" className="min-h-10 text-right font-medium underline underline-offset-4"
        onClick={() => inspect(info.replacement!)}>
        בחינת החלופה <bdi>{info.replacement}</bdi>
      </button>}
    </div>
  );
}

export function SupportAlerts({ dashboard, inspect }: { dashboard: Dashboard; inspect: (id: string) => void }) {
  const alternatives = new Map<string, string>();
  const usage = new Map<string, Set<string>>();
  for (const task of dashboard.tasks) {
    const active = dashboard.overrides[task.id] ?? task.defaults;
    for (const id of [active.primary, active.fallback, task.defaults.primary, task.defaults.fallback]) {
      if (!id) continue;
      const info = dashboard.discovery?.lifecycle[id];
      if (!info || info.status === 'active') continue;
      const options = id === active.fallback || id === task.defaults.fallback ? task.fallbackOptions : task.primaryOptions;
      const other = options.find(key => key !== id && dashboard.models.some(model => model.id === key && model.available)
        && (!dashboard.discovery?.lifecycle[key] || dashboard.discovery.lifecycle[key].status === 'active'));
      if (!info.replacement && other) alternatives.set(id, other);
      const labels = usage.get(id) ?? new Set<string>();
      const context = id === active.primary ? 'ראשי' : id === active.fallback ? 'גיבוי' : 'ברירת מחדל';
      labels.add(task.label + ' (' + context + ')');
      usage.set(id, labels);
    }
  }
  if (!usage.size) return null;
  return <aside aria-label="התראות תמיכה" className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-amber-950">
    <h2>שינויים בתמיכה במודלים</h2>
    <ul className="mt-2 divide-y divide-amber-200">
      {Array.from(usage, ([id, labels]) => <li key={id} className="py-1">
        <SupportNotice id={id} info={dashboard.discovery!.lifecycle[id]} inspect={inspect} />
        <p className="text-sm">{Array.from(labels).join(' · ')}</p>
        {alternatives.has(id) && <button type="button" className="min-h-10 text-sm underline"
          onClick={() => inspect(alternatives.get(id)!)}>
          בחינת אפשרות מהקטלוג <bdi>{alternatives.get(id)}</bdi>
        </button>}
      </li>)}
    </ul>
  </aside>;
}
