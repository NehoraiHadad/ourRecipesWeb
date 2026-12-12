import { useRef, useState } from 'react';
import Image from 'next/image';
import RecipeModal from '../RecipeModal';
import { useAuthContext } from '@/context/AuthContext';
import Modal from '../Modal';
import { RecipeEditForm, type RecipeEditPayload } from '../recipe/RecipeEditForm';
import { difficultyLabel } from '@/utils/difficulty';
import { RecipeService } from '@/services/recipeService';
import type { SerializedRecipe } from '@/lib/serializers/recipeTypes';
import { hasStructuredContent, previewIngredientLines } from '@/lib/recipes/recipeView';
import { TrashIcon } from '@/components/ui/icons';
import { NeedsReviewBadge } from './NeedsReviewBadge';
import type { RecipeListProps } from '@/types/management';

export type CollectionProps = RecipeListProps & { onLoadMore?: () => void };

function Thumbnail({ src }: { src: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return <Image unoptimized width={480} height={270} alt="" src={src}
    className="w-full aspect-video object-cover bg-secondary-50" onError={() => setFailed(true)} />;
}

// Keep selection, edit conflicts, and details identical in both layouts.
export default function RecipeList({
  recipes, selectedIds, onSelect, onRecipeUpdate, onDelete, hasMore,
  observerTarget, onLoadMore, grid = false
}: CollectionProps & { grid?: boolean }) {
  const { authState } = useAuthContext();
  const [detail, setDetail] = useState<SerializedRecipe | null>(null);
  const [edit, setEdit] = useState<SerializedRecipe | null>(null);
  const [error, setError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [busy, setBusy] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const request = useRef(0);
  const selection = new Set(selectedIds);

  async function open(row: SerializedRecipe, editing = false) {
    const id = ++request.current;
    setBusy(row.id);
    setError('');
    setSaveError('');
    try {
      // Never start an edit with a potentially stale list projection.
      const recipe = await RecipeService.fetchRecipe(row.telegram_id);
      if (id !== request.current) return;
      if (editing) setEdit(recipe);
      else setDetail(recipe);
    } catch {
      if (id === request.current) setError('טעינת המתכון נכשלה. בדקו את החיבור ונסו לפתוח אותו שוב.');
    } finally {
      if (id === request.current) setBusy(null);
    }
  }

  async function save(payload: RecipeEditPayload) {
    if (!edit || saving || !authState.canEdit) return;
    setSaving(true);
    setSaveError('');
    try {
      const updated = await RecipeService.saveRecipe(edit.telegram_id, { ...payload, expectedUpdatedAt: edit.updated_at });
      await onRecipeUpdate(updated);
      setEdit(null);
    } catch (reason) {
      setSaveError((reason as { status?: number })?.status === 409
        ? 'המתכון השתנה. העתיקו את הטיוטה ופתחו את הגרסה העדכנית.'
        : 'השמירה נכשלה. הטיוטה נשארה פתוחה ואפשר לנסות שוב.');
    } finally {
      setSaving(false);
    }
  }

  return <>
    {error && <p role="alert" className="sticky top-0 z-10 p-3 text-sm bg-red-50 text-red-900">{error}</p>}
    <ul className={grid
      ? 'grid grid-cols-1 gap-4 p-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4'
      : 'divide-y divide-secondary-200 bg-white'}>
      {recipes.map(recipe => {
        const title = recipe.title?.trim() || recipe.raw_content?.trim().split('\n')[0]?.slice(0, 64) || 'מתכון ללא שם';
        const selected = selection.has(recipe.id);
        const errors = recipe.parse_errors ?? [];
        return (
          <li key={recipe.id} className={[
            'relative min-w-0 flex flex-col [overflow-wrap:anywhere] motion-safe:transition-colors',
            grid ? 'rounded-xl overflow-hidden border shadow-warm' : '',
            selected ? 'bg-primary-50 ring-2 ring-inset ring-primary-900' : 'bg-white hover:bg-secondary-50'
          ].join(' ')}>
            {grid && recipe.image_url && <Thumbnail key={recipe.image_url} src={recipe.image_url} />}
            <div className="flex flex-1 flex-col gap-2 p-3 sm:p-4">
              <div className="flex flex-wrap items-center gap-2">
                {authState.canEdit && (
                  <label className="relative z-[1] flex h-11 w-11 items-center justify-center cursor-pointer">
                    <input type="checkbox" checked={selected} onChange={() => onSelect(recipe.id)}
                      className="h-5 w-5 accent-primary-900" aria-label={'בחירת ' + title} />
                  </label>
                )}
                <h3 className="flex-1 min-w-0 text-base font-semibold text-secondary-900">
                  <button type="button" onClick={() => void open(recipe)}
                    className="text-start after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-primary-900">
                    {title}
                  </button>
                </h3>
                {authState.canEdit && (
                  <div className="relative z-[1] flex gap-1">
                    <button type="button" onClick={() => void open(recipe, true)} aria-label={'עריכת ' + title}
                      className="min-h-11 px-3 rounded-lg text-primary-900 text-sm font-semibold hover:bg-primary-100">עריכה</button>
                    <button type="button" aria-label={'מחיקת ' + title}
                      onClick={() => { request.current++; setBusy(null); onDelete(recipe); }}
                      className="w-11 h-11 rounded-lg flex items-center justify-center text-red-700 hover:bg-red-50">
                      <TrashIcon size="sm" />
                    </button>
                  </div>
                )}
              </div>
              {busy === recipe.id && <p role="status" className="text-primary-900 text-sm">טוענים את הגרסה העדכנית…</p>}
              <div className="flex flex-wrap items-center gap-2 text-xs text-secondary-700">
                {recipe.needs_review && <NeedsReviewBadge />}
                <span className={'px-2 py-1 rounded-full ' + (recipe.is_parsed ? 'bg-green-100 text-green-900' : 'bg-amber-100 text-amber-900')}>
                  {recipe.is_parsed ? 'מובנה' : 'טקסט חופשי'}
                </span>
                {recipe.preparation_time != null && <span>{recipe.preparation_time} דקות</span>}
                {recipe.difficulty && <span>{difficultyLabel(recipe.difficulty)}</span>}
                {recipe.categories?.map((category, index) => <span key={index} className="rounded-full bg-secondary-100 px-2 py-1">{category}</span>)}
              </div>
              <div className="text-sm text-secondary-700 space-y-1">
                {hasStructuredContent(recipe) ? <>
                  {!!recipe.ingredients.length && <p className="line-clamp-2">{previewIngredientLines(recipe).join(' · ')}{recipe.ingredients.length > 3 && '…'}</p>}
                  {recipe.instructions && <p className="line-clamp-2">{recipe.instructions}</p>}
                </> : <p className="line-clamp-3">{recipe.raw_content}</p>}
              </div>
              {!!errors.length && <ul className="text-sm text-red-800 list-disc list-inside" aria-label="פרטים לתיקון">
                {errors.map((item, index) => <li key={index}>{item}</li>)}
              </ul>}
              <div className="mt-auto pt-2 flex flex-wrap justify-between gap-2 text-xs text-secondary-600">
                <span>נוצר ב־{new Date(recipe.created_at).toLocaleDateString('he-IL')}</span>
                {recipe.updated_at && <span>עודכן ב־{new Date(recipe.updated_at).toLocaleDateString('he-IL')}</span>}
              </div>
            </div>
          </li>
        );
      })}
    </ul>
    {hasMore && <div ref={observerTarget} className="p-4 text-center">
      <button type="button" onClick={onLoadMore} className="min-h-11 px-4 rounded-lg border text-primary-900">הצגת מתכונים נוספים</button>
    </div>}
    {detail && <RecipeModal recipe={detail} onClose={() => setDetail(null)} onUpdate={onRecipeUpdate} />}
    <Modal isOpen={!!edit} onClose={() => { if (!saving) setEdit(null); }} title="עריכת מתכון" size="lg">
      {edit && <>
        {saveError && <p role="alert" className="sticky top-0 z-10 p-3 text-red-900 bg-red-50">{saveError}</p>}
        {saving && <p role="status">שומרים את המתכון…</p>}
        <fieldset disabled={saving} className="min-w-0">
          <RecipeEditForm recipe={edit} onSave={save} onCancel={() => setEdit(null)} />
        </fieldset>
      </>}
    </Modal>
  </>;
}
