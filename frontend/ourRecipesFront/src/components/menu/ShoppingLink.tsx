import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { apiService } from '@/services/apiService';

type Props = { menuId: number; shared: boolean; disabled: boolean; onChange: (value: boolean) => void };

export default function ShoppingLink({ menuId, shared, disabled, onChange }: Props) {
  const [busy, setBusy] = useState(false);
  const [url, setUrl] = useState('');
  const [message, setMessage] = useState('');
  async function update(enable: boolean) {
    if (busy || disabled) return;
    setBusy(true);
    setMessage('');
    const endpoint = '/api/menus/' + menuId + '/shopping-list/link';
    try {
      if (enable) {
        const { key } = await apiService.post<{ key: string }>(endpoint, {});
        setUrl(location.origin + '/shop#' + key);
        setMessage('הקישור מוכן להעתקה.');
      } else {
        await apiService.delete(endpoint);
        setUrl('');
        setMessage('הקישור בוטל.');
      }
      onChange(enable);
    } catch {
      setMessage('לא הצלחנו לאשר את השינוי. רעננו את הדף כדי לבדוק את מצב הקישור.');
    } finally { setBusy(false); }
  }
  return <details className="print:hidden mt-2">
    <summary className="min-h-11 py-2 cursor-pointer text-primary-900">
      {shared ? 'קניות יחד · השיתוף פעיל' : 'קניות יחד'}
    </summary>
    <p className="text-sm text-secondary-700 mb-2">כל מי שקיבל את הקישור יכול לראות את הרשימה ולסמן קניות. הקישור נפרד משיתוף התפריט ותקף עד לביטולו.</p>
    {shared && !url && <p className="text-sm mb-2">יצירת קישור חדש תבטל את הקישור הקודם.</p>}
    {url && <input readOnly dir="ltr" aria-label="קישור לרשימת הקניות" value={url} onFocus={e => e.target.select()}
      className="w-full rounded-lg border p-2 text-sm mb-2" />}
    <div className="flex flex-wrap gap-2">
      {url ? <Button disabled={busy} size="sm" onClick={async () => {
        try { await navigator.clipboard.writeText(url); setMessage('הקישור הועתק.'); }
        catch { setMessage('בחרו את הקישור והעתיקו ידנית.'); }
      }}>העתקת קישור</Button> :
      <Button disabled={busy || disabled} size="sm" onClick={() => update(true)}>
        {shared ? 'החלפת הקישור הקיים' : 'יצירת קישור לקניות'}
      </Button>}
      {shared && <Button variant="secondary" disabled={busy || disabled} size="sm" onClick={() => update(false)}>ביטול הקישור</Button>}
    </div>
    <p role="status" className="mt-2 text-sm">{message}</p>
  </details>;
}
