import SimilarRecipes from '@/components/management/SimilarRecipes';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { difficultyOptions } from '@/utils/difficulty';
import { draftToChannelText, type RecipeDraft } from '@/components/recipe/recipeDraft';
import { UNCLEAR, type RecipeTranscription } from '@/lib/recipes/transcription';
import { MAX_PREP_MINUTES } from '@/lib/recipes/parserFields';

const field = 'mt-1 block w-full rounded-lg border border-secondary-300 bg-white px-3 py-2 text-base text-secondary-900';

export function ImportReview({ transcript, saving, onSave }: {
  transcript: RecipeTranscription;
  saving: boolean;
  onSave: (newText: string) => void;
}) {
  const [checked, setChecked] = useState(false);
  const [draft, setDraft] = useState<RecipeDraft>({
    title: transcript.title, categories: [], ingredientsText: transcript.ingredients.join('\n'),
    instructions: transcript.instructions.join('\n'), preparationTime: '', difficulty: '', image: null
  });
  const [categories, setCategories] = useState('');
  const tags = Array.from(new Set(categories.split(',').map(item => item.trim()).filter(Boolean)));
  const text = draftToChannelText({ ...draft, categories: tags });
  const minutes = Number(draft.preparationTime);
  const invalidTime = !!draft.preparationTime && (!Number.isInteger(minutes) || minutes < 1 || minutes > MAX_PREP_MINUTES);
  const unresolved = text.includes(UNCLEAR);
  const valid = !invalidTime && tags.length <= 5 && draft.title.trim() && draft.ingredientsText.replace(/[-•\s]/g, '') && draft.instructions.trim() && !unresolved;
  function update(fields: Partial<RecipeDraft>) {
    setChecked(false);
    setDraft(prev => ({ ...prev, ...fields }));
  }

  return (
    <fieldset disabled={saving} className="min-w-0 space-y-4 text-sm text-secondary-800">
      <div role="status" className="rounded-xl bg-amber-50 p-3 text-amber-950">
        <p className="font-semibold">טיוטה לבדיקה · עדיין לא נשמרה</p>
        <p>השוו לצילום ובדקו כמויות, שברים, זמני הכנה וטמפרטורות.</p>
        {!!transcript.uncertain.length && <>
          <p className="mt-2 font-medium">פרטים שהזיהוי שלהם לא היה ודאי</p>
          <ul className="list-inside list-disc [overflow-wrap:anywhere]">
            {transcript.uncertain.map((item, index) => <li key={index}>{item}</li>)}
          </ul>
        </>}
      </div>
      <label className="block">שם המתכון
        <input className={field} required maxLength={250} value={draft.title} onChange={e => update({ title: e.target.value })} />
      </label>
      <label className="block">מצרכים, אחד בכל שורה
        <textarea className={field} required rows={6} value={draft.ingredientsText} onChange={e => update({ ingredientsText: e.target.value })} />
      </label>
      <label className="block">הוראות הכנה
        <textarea className={field} required rows={8} value={draft.instructions} onChange={e => update({ instructions: e.target.value })} />
      </label>
      <SimilarRecipes title={draft.title} ingredients={draft.ingredientsText} />
      <details>
        <summary className="cursor-pointer py-2 text-primary-900 font-medium">פרטים לסינון ולחיפוש (רשות)</summary>
        <div className="space-y-3">
          <label className="block">קטגוריות מופרדות בפסיקים
            <input className={field} value={categories} onChange={e => { setCategories(e.target.value); setChecked(false); }} />
          </label>
          <label className="block">זמן הכנה בדקות
            <input className={field} type="number" min={1} max={MAX_PREP_MINUTES}
              value={draft.preparationTime} onChange={e => update({ preparationTime: e.target.value })} />
          </label>
          <label className="block">רמת קושי
            <select className={field} value={draft.difficulty} onChange={e => update({ difficulty: e.target.value as RecipeDraft['difficulty'] })}>
              <option value="">לא צוין</option>
              {difficultyOptions.map(level => <option value={level.value} key={level.value}>{level.label}</option>)}
            </select>
          </label>
        </div>
      </details>
      {invalidTime && <p role="alert" className="text-red-800">זמן ההכנה צריך להיות מספר שלם בין דקה ל־{MAX_PREP_MINUTES} דקות.</p>}
      {tags.length > 5 && <p role="alert" className="text-red-800">אפשר לשמור עד חמש קטגוריות.</p>}
      {unresolved && <p role="alert" className="text-red-800">לפני השמירה החליפו את הסימונים ״{UNCLEAR}״ בתוכן שבדקתם.</p>}
      <label className="flex items-center gap-2 min-h-11">
        <input type="checkbox" className="h-5 w-5 accent-primary-900" checked={checked} onChange={e => setChecked(e.target.checked)} />
        בדקתי את הטיוטה מול הצילום
      </label>
      <Button type="button" disabled={!checked || !valid || saving} onClick={() => onSave(text)}>
        {saving ? 'שומרים…' : 'אישור ושמירה בספר המתכונים'}
      </Button>
    </fieldset>
  );
}
