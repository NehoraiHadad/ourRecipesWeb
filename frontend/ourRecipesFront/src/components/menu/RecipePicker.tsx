import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import Modal from '@/components/Modal';
import { Button } from '@/components/ui/Button';
import { SearchService } from '@/services/searchService';
import { menuService } from '@/services/menuService';
import type { RecipeSummary } from '@/types';

type Props = {
  adding?: boolean;
  busy?: boolean;
  source?: { menuId: number; mealId: number; recipeId: number };
  onClose: () => void;
  onPick: (recipe: RecipeSummary) => void;
};

export default function RecipePicker({ adding, busy, source, onClose, onPick }: Props) {
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState(false);
  const [titles, setTitles] = useState<string[]>([]);
  const [results, setResults] = useState<RecipeSummary[]>([]);
  const [message, setMessage] = useState('');
  const [searching, setSearching] = useState(false);
  const [alternatives, setAlternatives] = useState<RecipeSummary[]>([]);
  const [hint, setHint] = useState('');
  const sequence = useRef(0);
  const { menuId, mealId, recipeId } = source ?? {};

  useEffect(() => {
    if (menuId == null || mealId == null || recipeId == null) return;
    let active = true;
    setHint('טוען הצעות…');
    menuService.getRecipeSuggestions(menuId, mealId, recipeId).then(response => {
      if (!active) return;
      setAlternatives(response.suggestions ?? []);
      setHint(response.suggestions?.length ? 'הצעות להחלפה' : 'אין הצעות כרגע. אפשר לחפש מתכון לפי שם.');
    }).catch(() => {
      if (active) setHint('טעינת ההצעות נכשלה. אפשר לחפש מתכון לפי שם.');
    });
    return () => { active = false; };
  }, [menuId, mealId, recipeId]);

  useEffect(() => {
    if (!editing || !query.trim()) return;
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const response = await SearchService.getSearchSuggestions(query.trim());
        if (active) setTitles(Array.from(new Set(response.data ?? [])).slice(0, 6));
      } catch { /* Search still works without autocomplete. */ }
    }, 300);
    return () => { active = false; clearTimeout(timer); };
  }, [query, editing]);

  async function search(value: string) {
    if (!value.trim()) return;
    const request = ++sequence.current;
    setEditing(false);
    setQuery(value);
    setTitles([]);
    setResults([]);
    setSearching(true);
    setMessage('מחפש מתכונים…');
    try {
      const response = await SearchService.search({ query: value.trim() });
      if (sequence.current !== request) return;
      const recipes = Object.values(response.results ?? {}).map(recipe => ({
        id: recipe.id, telegram_id: recipe.telegram_id, title: recipe.title || 'מתכון ללא שם',
        image_url: recipe.image_url ?? undefined,
        preparation_time: recipe.preparation_time ?? undefined,
        difficulty: recipe.difficulty ?? undefined, servings: recipe.servings ?? undefined,
        categories: recipe.categories?.join(', ') || ''
      }));
      setResults(recipes);
      setMessage(recipes.length ? 'תוצאות חיפוש (' + recipes.length + ')' : 'לא נמצאו מתכונים. נסו שם אחר.');
    } catch {
      if (sequence.current === request) setMessage('החיפוש נכשל. נסו שוב.');
    } finally {
      if (sequence.current === request) setSearching(false);
    }
  }

  function cards(recipes: RecipeSummary[]) {
    return recipes.map(recipe => (
      <button type="button" key={recipe.id} disabled={busy} onClick={() => onPick(recipe)}
        className="flex gap-3 [overflow-wrap:anywhere] items-center w-full text-right p-3 my-2 border rounded-xl hover:bg-primary-50 focus-visible:ring-2 disabled:opacity-60">
        {recipe.image_url && <Image unoptimized src={recipe.image_url} alt="" width={64} height={64} className="w-16 h-16 rounded-md object-cover" />}
        <span>
          <strong className="block">{recipe.title}</strong>
          <span className="text-sm text-secondary-700">{[recipe.categories,
            (recipe.cooking_time || recipe.preparation_time) && (recipe.cooking_time || recipe.preparation_time) + ' דק׳',
            recipe.difficulty].filter(Boolean).join(' · ')}</span>
        </span>
      </button>
    ));
  }

  return (
    <Modal isOpen onClose={() => { if (!busy) onClose(); }} size="lg"
      title={adding ? 'הוסף מתכון לארוחה' : 'בחר מתכון חלופי'}>
      <form className="flex gap-2" onSubmit={event => { event.preventDefault(); void search(query); }}>
        <input type="search" aria-label="חיפוש מתכון" placeholder="חיפוש לפי שם מתכון" value={query}
          className="min-w-0 flex-1 border rounded-lg p-2" disabled={busy}
          onChange={event => {
            sequence.current++;
            setSearching(false);
            setEditing(true);
            setQuery(event.target.value);
            setTitles([]);
            setResults([]);
            setMessage('');
          }} />
        <Button type="submit" disabled={!query.trim() || busy || searching}>חיפוש</Button>
      </form>
      {titles.map(title => <button key={title} type="button" disabled={busy} className="block w-full text-right p-3 border-b"
        onClick={() => void search(title)}>{title}</button>)}
      <p role="status" className="mt-3">{message}</p>
      {cards(results)}
      {source && <><p role="status" className="mt-3">{hint}</p>{cards(alternatives)}</>}
    </Modal>
  );
}
