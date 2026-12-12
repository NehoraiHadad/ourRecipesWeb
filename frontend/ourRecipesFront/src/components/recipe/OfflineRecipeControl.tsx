'use client';

import { useState, useEffect } from 'react';
import { useAuthContext } from '@/context/AuthContext';
import type { SerializedRecipe } from '@/lib/serializers/recipeTypes';
import {
  OFFLINE_CHANGE, OFFLINE_PAGE, offlineStatus, removeOfflineRecipe, saveOfflineRecipe
} from '@/services/offlineRecipes';

export default function OfflineRecipeControl({ recipe }: { recipe: SerializedRecipe }) {
  const { authState } = useAuthContext();
  if (!authState.user || !authState.isAuthenticated || !recipe.telegram_id) return null;
  const account = String(authState.user.id);
  return <Control key={account + ':' + recipe.telegram_id} recipe={recipe} account={account} />;
}

function Control({ recipe, account }: { recipe: SerializedRecipe; account: string }) {
  const [state, setState] = useState<ReturnType<typeof offlineStatus>>('missing');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    const refresh = () => setState(offlineStatus(account, recipe));
    refresh();
    window.addEventListener('storage', refresh);
    window.addEventListener('pageshow', refresh);
    window.addEventListener(OFFLINE_CHANGE, refresh);
    return () => {
      window.removeEventListener('storage', refresh);
      window.removeEventListener('pageshow', refresh);
      window.removeEventListener(OFFLINE_CHANGE, refresh);
    };
  }, [account, recipe]);

  async function update(remove: boolean) {
    setBusy(true);
    setNotice('');
    try {
      if (remove) removeOfflineRecipe(account, recipe.telegram_id);
      else await saveOfflineRecipe(account, recipe);
      setNotice(remove ? 'העותק הוסר מהמכשיר.' : 'הטקסט נשמר במכשיר עד ליציאה מהחשבון או להחלפתו.');
    } catch {
      setNotice(remove ? 'ההסרה נכשלה. בדקו הרשאות אחסון.' : 'השמירה נכשלה. בדקו את החיבור ואת שטח האחסון בדפדפן.');
    } finally { setBusy(false); }
  }

  const saved = state === 'saved' || state === 'stale';
  return (
    <div className="text-sm">
      <div className="flex flex-wrap items-center gap-x-4 text-primary-900">
        {state !== 'saved' && <button type="button" disabled={busy} className="flex items-center gap-1.5 min-h-11 font-medium"
          onClick={() => void update(false)}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          {busy ? 'שמירה…' : state === 'stale' ? 'עדכון העותק במכשיר' : 'שמירה לקריאה בלי רשת'}
        </button>}
        {saved && <>
          <a href={OFFLINE_PAGE + '#' + recipe.telegram_id} className="inline-flex min-h-11 items-center font-medium underline underline-offset-4">
            פתיחת העותק במכשיר
          </a>
          <button type="button" disabled={busy} className="min-h-11 text-secondary-700" onClick={() => void update(true)}>
            הסרה מהמכשיר
          </button>
        </>}
      </div>
      <p role="status" className="text-secondary-700">{notice}</p>
    </div>
  );
}
