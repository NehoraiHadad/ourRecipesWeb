import { useState } from 'react';
import type { SimilarResult } from '@/lib/recipes/similarRecipes';
import { apiService } from '@/services/apiService';
import { Button } from '@/components/ui/Button';

type Props = { title: string; ingredients: string };

export default function SimilarRecipes({ title, ingredients }: Props) {
  // Editing a title or ingredient invalidates the comparison, even in flight.
  return <Comparison key={JSON.stringify([title, ingredients])} title={title} ingredients={ingredients} />;
}

function Comparison({ title, ingredients }: Props) {
  const [result, setResult] = useState<SimilarResult>();
  const [loading, setLoading] = useState(false);
  const [failure, setFailure] = useState(false);

  async function check() {
    setFailure(false);
    setLoading(true);
    try {
      const response = await apiService.post<{data: SimilarResult}>('/api/recipes/manage/similar',
        { title, ingredients }, { cache: 'no-store', timeout: 20000 });
      setResult(response.data);
    } catch {
      setFailure(true);
    } finally {
      setLoading(false);
    }
  }

  return (
    <section aria-label="בדיקת מתכונים דומים" className="space-y-2 border-y border-secondary-100 py-3">
      <div className="flex flex-wrap gap-2 items-center">
        <Button type="button" variant="secondary" size="sm" disabled={loading || !ingredients.trim()} onClick={check}>
          {loading ? 'משווים…' : failure || result ? 'בדיקה חוזרת' : 'בדיקת מתכונים דומים'}
        </Button>
        {!result && <span className="text-secondary-700">לפי שם ומצרכים, בלי לשמור את הטיוטה</span>}
      </div>
      <div role="status">
        {failure ? 'הבדיקה נכשלה. אפשר לנסות שוב או להמשיך בבדיקת הטיוטה.' : result && (
          <>
            <p>{result.matches.length ? 'כדאי להשוות לפני שמירה. מוצגות עד שלוש התאמות.' : 'לא נמצאו התאמות קרובות בבדיקה.'}</p>
            <p className="text-secondary-700">{result.partial ? 'הבדיקה מוגבלת למתכונים האחרונים בלבד. ' : ''}
              נבדקו {result.scanned} מתכונים פעילים.</p>
          </>
        )}
      </div>
      {result?.matches.map(match => (
        <article key={match.telegramId} className="rounded-xl bg-primary-50 px-3 py-2 space-y-1 [overflow-wrap:anywhere]">
          <h4 className="font-medium">{match.title}{match.sameTitle && ' · שם זהה'}</h4>
          {match.shared.length > 0 && <p>מצרכים משותפים · {match.shared.join(', ')}</p>}
          {match.draftOnly.length > 0 && <p>רק בטיוטה · {match.draftOnly.join(', ')}</p>}
          {match.existingOnly.length > 0 && <p>רק במתכון הקיים · {match.existingOnly.join(', ')}</p>}
          {match.changedMeasures.length > 0 && <ul>
            {match.changedMeasures.map(item => <li key={item.name}>
              {item.name} · בטיוטה <bdi>{item.draft}</bdi>, במתכון הקיים <bdi>{item.existing}</bdi>
            </li>)}
          </ul>}
          <a href={'/recipe/' + match.telegramId} target="_blank" rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center text-primary-900 underline underline-offset-4">
            פתיחת המתכון הקיים בלשונית חדשה
          </a>
        </article>
      ))}
    </section>
  );
}
