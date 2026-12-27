import { useState } from 'react';
import type { Dashboard, Capability } from '@/lib/ai/control/types';
import { capabilities, capabilityLabels } from '@/lib/ai/control/families';
import { Button } from '@/components/ui/Button';
import { field } from './ModelSettings';
import { SupportNotice } from './ModelSupport';

export type CatalogAction = { refresh: true } | { id: string; capability: Capability; remove?: boolean };

export default function ModelCatalog({ dashboard, value, inspect, run, busy, locked }: {
  dashboard: Dashboard; value: string; inspect: (value: string) => void;
  run: (action: CatalogAction) => void; busy: boolean; locked: boolean;
}) {
  const [requested, setRequested] = useState<{ id: string; key: Capability }>();
  const [confirm, setConfirm] = useState<string>();
  const { discovery, custom = [], models, availableProviders } = dashboard;
  const id = value.trim();
  const ids = Array.from(new Set([...models.map(item => item.id), ...discovery?.ids ?? []]));
  const matching = ids.filter(item => item.toLowerCase().includes(id.toLowerCase()));
  const model = models.find(item => item.id === id);
  const candidates = capabilities(id);
  const enabled = model?.capabilities ?? [];
  const capability = requested?.id === id && candidates.includes(requested.key) ? requested.key : candidates[0];
  const support = id.includes(':') ? discovery?.lifecycle[id] : undefined;
  const connected = !availableProviders || (id.startsWith('kie:')
    ? availableProviders.kie : availableProviders.gemini || (capability === 'infographic' && availableProviders.googleImage));
  const retired = support?.status === 'retired';

  return <section aria-label="קטלוג מודלים" className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div>
        <h2 className="text-lg">קטלוג מודלים</h2>
        {discovery?.checkedAt && <p className="text-sm text-secondary-600">
          מועד הבדיקה האחרון · <bdi>{new Date(discovery.checkedAt).toLocaleString('he-IL')}</bdi>
        </p>}
      </div>
      <Button type="button" variant="secondary" disabled={locked} onClick={() => run({ refresh: true })}>רענון קטלוג</Button>
    </div>
    {discovery?.warnings.map(warning => <p className="text-sm text-amber-900" key={warning}>{warning}</p>)}
    <p className="text-sm leading-6 text-secondary-700">
      בחרו מודל מהרשימה או הזינו מזהה מלא עם קידומת הספק. הופעה בקטלוג אינה מבטיחה שהמודל זמין בחשבון שלכם.
    </p>
    <div className="grid gap-4 md:grid-cols-2">
      <div className="min-w-0">
        <label className="grid gap-1 text-sm">חיפוש או הזנת מזהה מודל
          <input type="search" dir="ltr" className={field} value={value} autoComplete="off" spellCheck={false}
            placeholder="gemini:gemini-3.8-flash" autoCapitalize="off" onChange={event => inspect(event.target.value)} />
        </label>
        <p className="mt-2 text-sm text-secondary-600">קידומות אפשריות · <bdi dir="ltr">gemini:</bdi> או <bdi dir="ltr">kie:</bdi></p>
        <ul className="mt-2 max-h-60 divide-y overflow-y-auto rounded-xl border px-2" aria-label="תוצאות חיפוש מודלים">
          {matching.map(item => <li key={item}>
            <button type="button" onClick={() => inspect(item)} aria-pressed={item === id}
              className="min-h-11 w-full rounded px-2 py-2 text-left text-sm [overflow-wrap:anywhere] hover:bg-secondary-50 aria-pressed:bg-primary-50 aria-pressed:text-primary-900">
              <bdi>{item}</bdi>
              {discovery?.lifecycle[item] && discovery.lifecycle[item].status !== 'active' &&
                <span className="block text-xs text-amber-900">שינוי בתמיכה</span>}
            </button>
          </li>)}
          {!matching.length && <li className="p-2 text-sm">אין התאמה בקטלוג. אפשר לבדוק את המזהה שהזנתם.</li>}
        </ul>
      </div>
      <div className="min-w-0 space-y-3 rounded-xl bg-secondary-50 p-4 text-sm [overflow-wrap:anywhere]">
        <h3 className="text-base">{id ? <bdi>{id}</bdi> : 'בדיקת תאימות'}</h3>
        {support && <div className={support.status === 'active' ? 'text-primary-900' : 'rounded-lg bg-amber-50 p-2 text-amber-950'}>
          <SupportNotice id={id} info={support} inspect={inspect} />
        </div>}
        {!support && (model || candidates.length > 0) && <p>מצב התמיכה במודל אינו ידוע.</p>}
        {!!enabled.length && <p>יכולות קיימות · {enabled.map(key => capabilityLabels[key]).join(' · ')}</p>}
        {!id ? <p>בחרו מודל כדי לראות אילו פעולות אפשר לבדוק עבורו.</p>
          : !candidates.length && !enabled.length ? <p>המזהה אינו נתמך. בדקו את קידומת הספק ואת שם המודל.</p>
          : capability && !retired && <>
            <label className="grid gap-1">יכולת לבדיקה
              <select className={field} value={capability} onChange={event => setRequested({ id, key: event.target.value as Capability })}>
                {candidates.map(key => <option key={key} value={key}>{capabilityLabels[key]}</option>)}
              </select>
            </label>
            <p className="leading-6">הבדיקה שולחת דוגמה לספק ועלולה לעלות כסף. לאחר הצלחה, המודל יתווסף לאפשרויות הבחירה לפעולה שנבדקה. הבחירות הקיימות לא ישתנו.</p>
            {!connected && <p className="text-amber-900">אין חיבור מוגדר לספק עבור היכולת הזאת.</p>}
            <Button type="button" disabled={locked || !connected}
              onClick={() => run({ id, capability })}>
                {enabled.includes(capability) ? 'בדיקת יכולת בתשלום' : 'בדיקה בתשלום והוספת יכולת'}
              </Button>
          </>}
      </div>
    </div>
    {busy && <p role="status">ממתינים לתשובת הספק…</p>}
    {locked && !busy && <p className="text-sm text-amber-900">כדי לעדכן את הקטלוג, שמרו או בטלו קודם את השינויים בטופס.</p>}
    {!!custom.length && <div className="border-t pt-4">
      <h3>יכולות שנבדקו ונוספו</h3>
      <ul className="divide-y">
        {custom.map(item => {
          const key = item.id + ':' + item.capability;
          return <li key={key} className="flex flex-wrap items-center gap-2 py-3">
            <div className="min-w-0 flex-1 basis-48 [overflow-wrap:anywhere]">
              <button type="button" className="text-primary-900 underline" onClick={() => {
                setRequested({ id: item.id, key: item.capability });
                inspect(item.id);
              }}><bdi>{item.id}</bdi></button>
              <p className="text-sm">{capabilityLabels[item.capability]} · {new Date(item.verifiedAt).toLocaleDateString('he-IL')}</p>
            </div>
            {confirm === key ? <>
              <Button variant="ghost" onClick={() => setConfirm(undefined)}>ביטול</Button>
              <Button disabled={locked} onClick={() => { setConfirm(undefined); run({ id: item.id, capability: item.capability, remove: true }); }}>אישור הסרה</Button>
            </> : <Button variant="secondary" disabled={locked} onClick={() => setConfirm(key)}>הסרת יכולת</Button>}
          </li>;
        })}
      </ul>
    </div>}
  </section>;
}
