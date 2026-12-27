import { AI_TIMEOUT, aiErrorMessage } from '@/services/aiFeedback';
import { useEffect, useState } from 'react';
import Image from 'next/image';
import { apiService } from '@/services/apiService';
import { RecipeService } from '@/services/recipeService';
import type { SerializedRecipe } from '@/lib/serializers/recipeTypes';
import { readTranscription, type RecipeTranscription } from '@/lib/recipes/transcription';
import { Button } from '@/components/ui/Button';
import Modal from '../Modal';
import { checkCapture, prepareCapture } from './capture';
import { ImportReview } from './ImportReview';

export default function RecipeImport({ disabled, onSaved }: {
  disabled: boolean;
  onSaved: (recipe: SerializedRecipe) => void;
}) {
  const [open, setOpen] = useState(false);
  const [photo, setPhoto] = useState('');
  const [transcript, setTranscript] = useState<RecipeTranscription | null>(null);
  const [busy, setBusy] = useState<'reading' | 'saving' | null>(null);
  const [error, setError] = useState('');
  const [discard, setDiscard] = useState(false);
  const [zoom, setZoom] = useState(false);

  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo); }, [photo]);

  function close() {
    setOpen(false);
    setPhoto('');
    setZoom(false);
    setTranscript(null);
    setDiscard(false);
    setError('');
  }

  async function transcribe() {
    if (!photo || busy || transcript) return;
    setBusy('reading');
    setError('');
    try {
      const image = await prepareCapture(photo);
      const response = await apiService.post<{ data: RecipeTranscription }>(
        '/api/recipes/transcribe', { image }, { timeout: AI_TIMEOUT.text });
      const result = readTranscription(response.data);
      if (!result) throw new Error('Invalid transcript');
      setTranscript(result);
    } catch (reason) {
      const status = (reason as { status?: number })?.status;
      setError(status === 403 || status === 401 ? 'נדרשת הרשאת עריכה לייבוא מתכון.'
        : status === 400 ? 'הצילום אינו תקין. בחרו צילום אחר.'
        : aiErrorMessage(reason, 'לא הצלחנו לקרוא את המתכון. בדקו את החיבור או בחרו צילום ברור יותר.'));
    } finally {
      setBusy(null);
    }
  }

  async function save(newText: string) {
    if (!transcript || busy) return;
    setBusy('saving');
    setError('');
    try {
      const recipe = await RecipeService.addRecipe({ newText });
      if (!recipe?.id) throw new Error('Missing saved recipe');
      close();
      onSaved(recipe);
    } catch {
      setError('לא התקבל אישור שמירה. הטיוטה נשארה פתוחה. בדקו אם המתכון נוסף לפני ניסיון חוזר.');
    } finally {
      setBusy(null);
    }
  }

  return <>
    <Button size="sm" variant="secondary" disabled={disabled} type="button" onClick={() => setOpen(true)}>ייבוא מתמונה</Button>
    <Modal isOpen={open} title="ייבוא מתכון מצילום" size="xl" showCloseButton={!busy}
      closeOnOutsideClick={!transcript && !busy} onClose={() => {
        if (busy) return;
        if (transcript) setDiscard(true);
        else close();
      }}>
      {discard && <aside role="alert" className="sticky top-14 z-10 bg-amber-50 rounded-xl p-3">
        <p>לסגור בלי לשמור את הטיוטה?</p>
        <div className="flex gap-2 mt-2">
          <Button type="button" onClick={() => setDiscard(false)}>המשך עריכה</Button>
          <Button type="button" variant="ghost" onClick={close}>מחיקת הטיוטה</Button>
        </div>
      </aside>}
      <div className={transcript ? 'grid gap-4 md:grid-cols-2' : 'space-y-4'}>
        <div className="space-y-3 min-w-0 md:sticky md:top-16 md:self-start">
          {!transcript && <>
            <p>צלמו דף אחד בכתב יד או בדפוס, באור אחיד ובלי פרטים אישיים.</p>
            <label className="block text-sm font-medium">צילום המתכון · JPG, PNG או WebP עד 12 MB
              <input type="file" disabled={!!busy} accept="image/jpeg,image/png,image/webp"
                className="block w-full text-sm my-2 file:rounded-lg file:border-0 file:bg-primary-50 file:text-primary-900 file:p-3"
                onChange={event => {
                  const file = event.target.files?.[0];
                  if (!file) return;
                  const problem = checkCapture(file);
                  setZoom(false);
                  setError(problem);
                  setPhoto(problem ? '' : URL.createObjectURL(file));
                }} />
            </label>
          </>}
          {photo && <>
            <div className="overflow-auto max-h-[48dvh] rounded-lg bg-secondary-50" tabIndex={zoom ? 0 : undefined}
              role="region" aria-label="תצוגת הצילום">
              <Image unoptimized src={photo} width={600} height={780} alt="צילום המקור להשוואה"
                className={zoom ? 'w-[220%] max-w-none h-auto' : 'w-full h-auto max-h-[42dvh] object-contain'} />
            </div>
            <button type="button" aria-pressed={zoom} onClick={() => setZoom(value => !value)}
              className="text-sm text-primary-900 underline underline-offset-4 min-h-11">
              {zoom ? 'הצגת הצילום המלא' : 'הגדלת הצילום'}
            </button>
          </>}
          {!transcript && <>
            <p className="text-sm text-secondary-700">בלחיצה על תמלול נשלח עותק של הצילום ל־Google Gemini לקריאה. בספר המתכונים יישמר רק הטקסט שתאשרו.</p>
            <Button type="button" disabled={!photo || !!busy} onClick={transcribe}>
              {busy === 'reading' ? 'קוראים את הצילום…' : 'תמלול הצילום'}
            </Button>
          </>}
        </div>
        {transcript && <ImportReview transcript={transcript} saving={!!busy || discard} onSave={save} />}
      </div>
      {error && <p role="alert" className="mt-3 text-sm text-red-800">{error}</p>}
    </Modal>
  </>;
}
