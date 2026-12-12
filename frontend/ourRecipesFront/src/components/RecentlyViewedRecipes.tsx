import { useState } from 'react';
import { useRecipeHistory } from '@/contexts/RecipeHistoryContext';
import styles from './discovery.module.css';
import { FavoriteButton } from './recipe/RecipeCard';

const relative = new Intl.RelativeTimeFormat('he', { numeric: 'auto' });
function timeAgo(date: string) {
  const minutes = Math.max(0, Math.floor((Date.now() - Date.parse(date)) / 60000));
  if (!Number.isFinite(minutes)) return '';
  if (minutes < 1) return 'כרגע';
  if (minutes < 60) return relative.format(-minutes, 'minute');
  if (minutes < 1440) return relative.format(-Math.floor(minutes / 60), 'hour');
  return relative.format(-Math.floor(minutes / 1440), 'day');
}

export function RecentlyViewedRecipes({ onRecipeClick }: { onRecipeClick: (id: number) => void }) {
  const { recentlyViewed, removeFromHistory, clearHistory } = useRecipeHistory();
  const [confirm, setConfirm] = useState(false);
  if (!recentlyViewed.length) return null;

  return (
    <section aria-label="נצפו לאחרונה" className="mt-5">
      <div className="flex items-center gap-3 justify-between">
        <h2 className={styles.historyTitle}>
          <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
            <path d="M4 7C10 -3 25 5 21 16C17 26 3 22 3 12M3 3V8L8 7M12 6V12L16 15" />
          </svg>
          נצפו לאחרונה
        </h2>
        <button type="button" className="text-sm text-primary-900 min-h-11 underline"
          onClick={() => setConfirm(!confirm)} aria-expanded={confirm}>{confirm ? 'ביטול' : 'ניקוי ההיסטוריה'}</button>
      </div>
      {confirm && (
        <div className="flex items-center justify-between gap-2 text-sm text-secondary-800">
          לנקות את כל הרשימה במכשיר הזה?
          <button type="button" className="text-rose-800 min-h-11 underline"
            onClick={() => { setConfirm(false); clearHistory(); }}>כן, לנקות</button>
        </div>
      )}
      <ul className="flex gap-3 overflow-x-auto snap-x pt-1 pb-3 px-1 -mx-1">
        {recentlyViewed.map(recipe => (
          <li key={recipe.id} className={styles.card + ' flex flex-col w-44 sm:w-56 shrink-0 snap-start'}>
            <button type="button" aria-haspopup="dialog" onClick={() => onRecipeClick(recipe.id)}
              className="flex-1 text-right p-3 pb-1 rounded-xl hover:text-primary-900">
              <span className="line-clamp-2 font-medium break-words">{recipe.title}</span>
              <time className="text-xs text-secondary-700" dateTime={recipe.lastViewedAt}>{timeAgo(recipe.lastViewedAt)}</time>
            </button>
            <div className="flex justify-between items-center px-1 pb-1">
              <FavoriteButton id={recipe.id} title={recipe.title} />
              <button type="button" className="text-sm px-2 min-h-11 text-secondary-700 hover:text-rose-800"
                aria-label={'הסרה מההיסטוריה · ' + recipe.title}
                onClick={() => removeFromHistory(recipe.id)}>הסרה</button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
