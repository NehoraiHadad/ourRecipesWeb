import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import type { Menu } from '@/types';
import styles from './Menu.module.css';

const weekdays = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
const dragType = 'application/x-recipe-menu-id';
type Plan = Record<string, number>;

function dateKey(date: Date) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(n => String(n).padStart(2, '0')).join('-');
}

// Advance calendar dates, not multiples of 24 hours across DST transitions.
export function weekDays(today: Date, offset: number) {
  return weekdays.map((label, index) => {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - today.getDay() + offset * 7 + index, 12);
    return { label, key: dateKey(date), date: date.getDate() + '/' + (date.getMonth() + 1) };
  });
}

function readPlan(key: string): Plan {
  const value = JSON.parse(localStorage.getItem(key) || '{}');
  const plan: Plan = {};
  for (const [date, id] of Object.entries(value)) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(date) && typeof id === 'number' && Number.isSafeInteger(id) && id > 0) plan[date] = id;
  }
  return plan;
}

export default function WeeklyPlanner({ menus, owner, more }: { menus: Menu[]; owner: string; more: boolean }) {
  const key = 'menu-week:v1:' + encodeURIComponent(owner);
  const [week, setWeek] = useState(0);
  const [plan, setPlan] = useState<Plan>({});
  const [temporary, setTemporary] = useState(false);
  const [message, setMessage] = useState('');
  const [over, setOver] = useState('');
  const today = new Date();
  const days = weekDays(today, week);
  const options = Array.from(new Map(menus.filter(menu => String(menu.user_id) === owner)
    .map(menu => [menu.id, menu])).values());
  const count = days.filter(day => plan[day.key]).length;

  useEffect(() => {
    function sync(event?: StorageEvent) {
      if (event?.key && event.key !== key) return;
      try {
        setPlan(readPlan(key));
        setTemporary(false);
      } catch {
        setTemporary(true);
      }
    }
    sync();
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [key]);

  function assign(day: typeof days[number], id: number) {
    const selected = options.find(menu => menu.id === id);
    if (id !== 0 && !selected) return;
    const next = { ...plan };
    if (selected) next[day.key] = id;
    else delete next[day.key];
    setPlan(next);
    setMessage(day.label + ' ' + day.date + ' · ' + (selected?.name ?? 'השיבוץ הוסר'));
    try {
      localStorage.setItem(key, JSON.stringify(next));
      setTemporary(false);
    } catch { setTemporary(true); }
  }

  if (!options.length) return null;
  return (
    <details className="mb-5 border-y border-secondary-200">
      <summary className="cursor-pointer py-3 font-medium text-primary-900">
        תכנון שבועי <span className="text-sm text-secondary-700 font-normal">· {count} מתוך 7 ימים</span>
      </summary>
      <div className={styles.arrive + ' pb-4'}>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <button type="button" className="text-primary-900 min-h-11" onClick={() => { setWeek(week - 1); setMessage(''); }}>שבוע קודם</button>
          <div className="text-center">
            <p aria-live="polite"><bdi dir="ltr">{days[0].date} – {days[6].date}</bdi> · {days[6].key.slice(0, 4)}</p>
            {!!week && <button type="button" className="text-primary-900 text-sm underline py-2" onClick={() => { setWeek(0); setMessage(''); }}>השבוע הנוכחי</button>}
          </div>
          <button type="button" className="text-primary-900 min-h-11" onClick={() => { setWeek(week + 1); setMessage(''); }}>שבוע הבא</button>
        </div>
        <p className="text-sm text-secondary-700">
          בחרו תפריט לכל יום או גררו אותו אל היום הרצוי. אפשר לבחור ״ללא תפריט״ להסרת שיבוץ.
          {more && ' לרשימה המלאה טענו תפריטים נוספים בתחתית העמוד.'}
        </p>
        <div className="flex gap-2 overflow-x-auto py-3" aria-hidden="true">
          {options.map(menu => (
            <span key={menu.id} draggable className="shrink-0 max-w-56 truncate cursor-grab px-3 py-2 rounded-lg bg-primary-50 text-primary-900"
              onDragStart={event => {
                event.dataTransfer.effectAllowed = 'copy';
                event.dataTransfer.setData(dragType, String(menu.id));
              }} onDragEnd={() => setOver('')}>⠿ {menu.name}</span>
          ))}
        </div>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {days.map(day => {
            const id = plan[day.key];
            const current = options.find(menu => menu.id === id);
            const name = day.label + ' ' + day.date;
            return (
              <div key={day.key} className={'min-w-0 p-3 border rounded-xl motion-safe:transition-colors ' +
                (over === day.key ? 'bg-primary-100 border-primary-900' : 'bg-white border-secondary-200')}
                onDragOver={event => {
                  if (!event.dataTransfer.types.includes(dragType)) return;
                  event.preventDefault();
                  event.dataTransfer.dropEffect = 'copy';
                  setOver(day.key);
                }}
                onDragLeave={() => setOver('')}
                onDrop={event => {
                  event.preventDefault();
                  setOver('');
                  const selected = Number(event.dataTransfer.getData(dragType));
                  if (selected > 0) assign(day, selected);
                }}>
                <div className="flex flex-wrap items-center justify-between gap-1 mb-1 text-sm">
                  <span className="font-medium">{name}{day.key === dateKey(today) && ' · היום'}</span>
                  {current && <Link aria-label={'פתיחת ' + current.name + ' ליום ' + name}
                    href={'/menus/' + current.id} className="underline text-primary-900 py-1">לתפריט</Link>}
                </div>
                <select aria-label={'תפריט ליום ' + name} className="w-full min-h-11 rounded-lg border p-2 bg-white"
                  value={id || ''} onChange={event => assign(day, Number(event.target.value))}>
                  <option value="">ללא תפריט</option>
                  {!!id && !current && <option value={id} disabled>{more ? 'התפריט טרם נטען' : 'התפריט לא זמין'}</option>}
                  {options.map(menu => <option key={menu.id} value={menu.id}>{menu.name}</option>)}
                </select>
              </div>
            );
          })}
        </div>
        <p className="text-sm text-secondary-700 mt-3" role="status">
          {message && message + ' · '}{temporary ? 'האחסון לא זמין. השינויים זמניים בלבד.' : 'התכנון נשמר בחשבון הזה בדפדפן הנוכחי בלבד.'}
        </p>
      </div>
    </details>
  );
}
