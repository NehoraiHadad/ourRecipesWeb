'use client';

import { useEffect, useRef, useState } from 'react';
import { useVisibleRefresh } from '@/hooks/useVisibleRefresh';
import type { ShoppingListItem } from '@/types';
import { Button } from '@/components/ui/Button';

const endpoint = '/api/shopping-list/collaborate';
type List = { name: string; shopping_list_items: ShoppingListItem[] };

function Checklist({ access }: { access: string }) {
  const [list, setList] = useState<List>();
  const [revoked, setRevoked] = useState(false);
  const [problem, setProblem] = useState('');
  const [saving, setSaving] = useState(false);
  const [missing, setMissing] = useState(false);
  const sequence = useRef(0);
  const headers = { 'X-Shopping-Key': access };
  async function refresh() {
    const current = ++sequence.current;
    try {
      const response = await fetch(endpoint, { headers, cache: 'no-store', credentials: 'omit' });
      if (current !== sequence.current) return;
      if (response.status === 404) { setRevoked(true); setList(undefined); return; }
      if (!response.ok) throw Error();
      const latest: List = await response.json();
      if (current !== sequence.current) return;
      setList(latest);
      setProblem('');
    } catch {
      if (current === sequence.current) setProblem('אין עדכון מהשרת. בדקו את החיבור ונסו שוב.');
    }
  }
  const first = useRef(refresh);
  useEffect(() => { void first.current(); }, []);
  useVisibleRefresh(!revoked && !saving, refresh);

  async function toggle(id: number, checked: boolean) {
    sequence.current++;
    setSaving(true);
    try {
      const response = await fetch(endpoint, {
        method: 'PATCH', credentials: 'omit', headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, is_checked: checked })
      });
      if (!response.ok) throw Error();
      setList(old => old && ({ ...old, shopping_list_items: old.shopping_list_items.map(item =>
        item.id === id ? { ...item, is_checked: checked } : item) }));
      setProblem('');
    } catch { setProblem('לא הצלחנו לאשר את הסימון. רעננו כדי לבדוק את הרשימה.'); }
    finally { setSaving(false); }
  }

  const items = list?.shopping_list_items ?? [];
  const remaining = items.filter(item => !item.is_checked);
  return <section className="max-w-xl mx-auto px-5 py-6">
    <h1 className="recipe-heading">{list?.name || 'קניות יחד'}</h1>
    {revoked ? <p role="alert">הקישור בוטל או אינו תקין. בקשו קישור חדש מבעל הרשימה.</p> :
      <>
        {problem && <p role="alert" className="my-3 text-rose-800">{problem}</p>}
        {!list && !problem && <p role="status">טוענים את הרשימה…</p>}
        {list && <>
          <p role="status" className="my-2 text-primary-900">{remaining.length ? 'נותרו לקנייה · ' + remaining.length : items.length ? 'הכול מוכן!' : 'הרשימה ריקה'}</p>
          <label className="inline-flex min-h-11 items-center gap-2">
            <input type="checkbox" checked={missing} onChange={e => setMissing(e.target.checked)} />רק מה שחסר
          </label>
          {(missing ? remaining : items).map(item =>
            <label key={item.id} className="flex gap-3 items-center py-4 border-b border-secondary-200">
              <input type="checkbox" disabled={saving || item.at_home} checked={item.is_checked}
                onChange={e => toggle(item.id, e.target.checked)} className="size-5 accent-primary-900" />
              <span className={item.is_checked ? 'line-through' : ''}>{item.ingredient_name}</span>
              {item.at_home && <small>יש בבית</small>}
              <span className="mr-auto text-primary-900">{item.quantity}</span>
            </label>)}
        </>}
        <p className="text-secondary-700 text-sm mt-5">הסימונים משותפים ומתעדכנים כל כמה שניות כשהדף פתוח ויש חיבור.</p>
        <Button className="mt-3" variant="secondary" disabled={saving} onClick={refresh}>רענון</Button>
      </>}
  </section>;
}

export default function SharedShopping() {
  const [access, setAccess] = useState<string>();
  useEffect(() => {
    const read = () => setAccess(location.hash.slice(1));
    read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);
  if (access === undefined) return null;
  return /^[0-9a-f]{64}$/.test(access) ? <Checklist key={access} access={access} /> :
    <p className="p-6 text-center" role="alert">הקישור לרשימה אינו תקין.</p>;
}
