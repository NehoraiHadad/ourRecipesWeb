'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import Spinner from '@/components/ui/Spinner';
import type { Dashboard, Settings } from '@/lib/ai/control/types';
import { apiService } from '@/services/apiService';
import { aiErrorMessage } from '@/services/aiFeedback';
import ModelSettings from './ModelSettings';
import ModelCatalog, { type CatalogAction } from './ModelCatalog';
import { SupportAlerts } from './ModelSupport';
import ModelTrials from './ModelTrials';
import Usage, { invalidRate, type Rates } from './Usage';

const endpoint = '/api/manage/ai';
const read = () => apiService.get<{ data: Dashboard }>(endpoint, { timeout: 30000 });
const sections = ['מודלים', 'בדיקה והשוואה', 'שימוש ועלויות', 'קטלוג מודלים'];

export default function AiControlCenter() {
  const [dashboard, setDashboard] = useState<Dashboard>();
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let mounted = true;
    read().then(({ data }) => {
      if (!data) throw new Error('Missing dashboard');
      if (mounted) setDashboard(data);
    }).catch(reason => {
      if (mounted) setError(aiErrorMessage(reason, 'טעינת הגדרות ה־AI נכשלה.'));
    });
    return () => { mounted = false; };
  }, [attempt]);

  if (error) return <div className="space-y-3">
    <p role="alert" className="text-red-700">{error}</p>
    <Button onClick={() => { setError(''); setAttempt(value => value + 1); }}>ניסיון נוסף</Button>
  </div>;
  return dashboard ? <Editor initial={dashboard} /> : <Spinner message="טוענים הגדרות ונתוני שימוש…" />;
}

function priceInputs(dashboard: Dashboard): Rates {
  return Object.fromEntries(Object.entries(dashboard.prices).map(([id, value]) => [id, String(value)]));
}

function Editor({ initial }: { initial: Dashboard }) {
  const [dashboard, setDashboard] = useState(initial);
  const [overrides, setOverrides] = useState(initial.overrides);
  const [rates, setRates] = useState(() => priceInputs(initial));
  const [trialBusy, setTrialBusy] = useState(false);
  const [modelId, setModelId] = useState('');
  const [section, setSection] = useState(0);
  const [pending, setPending] = useState<'refresh' | 'save' | 'reload' | 'catalog' | null>(null);
  const [error, setError] = useState('');
  const [conflict, setConflict] = useState(false);
  const [notice, setNotice] = useState('');

  const prices = Object.fromEntries(Object.entries(rates).filter(([, value]) => value.trim())
    .map(([id, value]) => [id, Number(value)]));
  const invalid = Object.values(rates).some(invalidRate);
  const dirty = invalid || dashboard.tasks.some(({ id }) => {
    const before = dashboard.overrides[id], after = overrides[id];
    return before?.primary !== after?.primary || before?.fallback !== after?.fallback;
  }) || dashboard.models.some(({ id }) => dashboard.prices[id] !== prices[id]);

  function reset(data: Dashboard) {
    setDashboard(data);
    setOverrides(data.overrides);
    setRates(priceInputs(data));
    setNotice('');
    setError('');
    setConflict(false);
  }

  // Trials can finish after an edit or a save on another tab. Only merge
  // metrics priced at the current version, never replace the local draft.
  async function refreshTrialMetrics() {
    try {
      const { data } = await read();
      setDashboard(current => current.version === data.version
        ? { ...current, metrics: data.metrics } : current);
    } catch {
      setError('הבדיקה הסתיימה, אך רענון נתוני השימוש נכשל.');
    }
  }

  async function update(action: 'save' | 'refresh' | 'reload') {
    if (pending) return;
    setPending(action);
    setNotice('');
    setError('');
    try {
      const settings: Settings = { version: dashboard.version, overrides, prices };
      const { data } = action === 'save'
        ? await apiService.put<{ data: Dashboard }>(endpoint, settings, { timeout: 30000 })
        : await read();
      if (action === 'refresh' && dirty) {
        if (dashboard.version !== data.version) setConflict(true);
        else setDashboard(data);
      } else reset(data);
      if (action === 'save') setNotice('ההגדרות נשמרו לכל המשתמשים.');
    } catch (reason) {
      if ((reason as { status?: number })?.status === 409) setConflict(true);
      else setError(aiErrorMessage(reason, action === 'save' ? 'השמירה נכשלה. השינויים נשארו בטופס.' : 'רענון הנתונים נכשל.'));
    } finally {
      setPending(null);
    }
  }

  function inspect(id: string) {
    setModelId(id);
    setSection(3);
  }

  async function changeCatalog(action: CatalogAction) {
    if (pending || dirty || conflict || trialBusy) return;
    setPending('catalog');
    setNotice('');
    setError('');
    try {
      const url = endpoint + '/models';
      const { data } = 'remove' in action && action.remove
        ? await apiService.delete<{ data: Dashboard }>(url, {
            body: JSON.stringify({ id: action.id, capability: action.capability }),
            headers: { 'Content-Type': 'application/json' }, timeout: 30000
          })
        : await apiService.post<{ data: Dashboard }>(url, action, { timeout: 135000 });
      reset(data);
      setNotice('refresh' in action ? 'הקטלוג עודכן.' : action.remove ? 'היכולת הוסרה.' : 'הבדיקה הצליחה. המודל זמין לבחירה בלשונית מודלים.');
    } catch (reason) {
      setError(aiErrorMessage(reason, 'עדכון הקטלוג נכשל. בדקו את מצב המודל לפני ניסיון נוסף.'));
    } finally {
      setPending(null);
    }
  }

  return <>
    <SupportAlerts dashboard={dashboard} inspect={inspect} />
    <nav className="mb-4 grid grid-cols-2 sm:grid-cols-4 rounded-xl bg-secondary-100 p-1" aria-label="מרכז הבקרה">
      {sections.map((title, index) => <button key={title} type="button" aria-pressed={index === section}
        className="min-h-11 rounded-lg px-1 text-sm font-medium text-secondary-700 transition-colors hover:text-primary-900 aria-pressed:bg-white aria-pressed:text-primary-900 aria-pressed:shadow-sm sm:text-base"
        onClick={() => setSection(index)}>{title}</button>)}
    </nav>
    <div className="rounded-2xl border border-secondary-200 bg-white p-4 shadow-warm sm:p-6">
      <fieldset hidden={section !== 0} className="min-w-0" disabled={!!pending}>
        <ModelSettings dashboard={dashboard} overrides={overrides} change={(task, choice) => {
          const next = { ...overrides };
          if (choice) next[task.id] = choice;
          else delete next[task.id];
          setOverrides(next);
          setNotice('');
        }} />
      </fieldset>
      <fieldset hidden={section !== 1} disabled={pending === 'catalog'} className="min-w-0">
        {pending === 'catalog' && <p role="status">המתינו לסיום עדכון הקטלוג לפני בדיקה נוספת.</p>}
        <ModelTrials dashboard={dashboard} onComplete={refreshTrialMetrics} onBusy={setTrialBusy} />
      </fieldset>
      <fieldset hidden={section !== 2} className="min-w-0" disabled={!!pending}>
        <Usage dashboard={dashboard} rates={rates} onPrice={(id, value) => {
          setRates({ ...rates, [id]: value });
          setNotice('');
        }} refresh={() => update('refresh')} loading={pending === 'refresh'} />
      </fieldset>
      <fieldset hidden={section !== 3} className="min-w-0" disabled={!!pending || trialBusy}>
        {trialBusy && <p role="status">המתינו לסיום בדיקת המודלים לפני שינוי הקטלוג.</p>}
        <ModelCatalog dashboard={dashboard} value={modelId} inspect={inspect} run={changeCatalog}
          busy={pending === 'catalog'} locked={dirty || conflict || !!pending} />
      </fieldset>
    </div>
    {(dirty || notice || error || conflict) && <div className="sticky bottom-0 z-10 mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-secondary-200 bg-white p-3 shadow-lg">
      {error && <p role="alert" className="w-full text-red-700">{error}</p>}
      {notice && <p role="status" className="text-primary-900">{notice}</p>}
      {conflict ? <>
        <p role="alert" className="flex-1 basis-52 text-amber-900">ההגדרות השתנו במקביל. טעינת הגרסה העדכנית תמחק את השינויים המקומיים.</p>
        <Button disabled={!!pending} onClick={() => update('reload')}>ויתור על השינויים וטעינה מחדש</Button>
      </> : dirty && <>
        <p role="status" className="flex-1 basis-36 text-sm">{invalid ? 'בדקו את התעריפים בלשונית שימוש ועלויות.' : 'יש שינויים שטרם נשמרו'}</p>
        <Button variant="ghost" disabled={!!pending} onClick={() => reset(dashboard)}>ביטול שינויים</Button>
        <Button isLoading={pending === 'save'} disabled={!!pending || invalid} onClick={() => update('save')}>שמירת שינויים</Button>
      </>}
    </div>}
  </>;
}
