import { AI_TIMEOUT, aiErrorMessage } from '@/services/aiFeedback';
import Image from 'next/image';
import React, { useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { apiService } from '@/services/apiService';

const MAX_SIZE = 5 * 1024 * 1024;

interface RecipeImageFieldProps {
  image: string | null;
  onChange: (image: string | null) => void;
  onBusyChange: (busy: boolean) => void;
  recipeContent: string;
}

type Undo = { image: string | null; generated: boolean };

export default function RecipeImageField({ image, onChange, onBusyChange, recipeContent }: RecipeImageFieldProps) {
  const input = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<'upload' | 'generate' | null>(null);
  const [error, setError] = useState('');
  const [previous, setPrevious] = useState<Undo | null>(null);
  const [generated, setGenerated] = useState(false);

  function begin(kind: 'upload' | 'generate') {
    setError('');
    setPending(kind);
    onBusyChange(true);
  }

  function finish() {
    setPending(null);
    onBusyChange(false);
  }

  function replace(source: string, ai: boolean) {
    setPrevious({ image, generated });
    setGenerated(ai);
    onChange(source);
  }

  function handleUpload(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || pending) return;
    if (!file.type.startsWith('image/') || !file.size) {
      setError('יש לבחור קובץ תמונה תקין.');
      return;
    }
    if (file.size > MAX_SIZE) {
      setError('יש לבחור תמונה בגודל עד 5 מגה־בייט.');
      return;
    }

    begin('upload');
    const reader = new FileReader();
    // loadend fires on errors as well. Never replace the draft with a failed read.
    reader.onload = () => {
      if (typeof reader.result === 'string') replace(reader.result, false);
    };
    reader.onerror = () => setError('קריאת הקובץ נכשלה. אפשר לנסות תמונה אחרת.');
    reader.onloadend = finish;
    reader.readAsDataURL(file);
  }

  async function generate() {
    if (pending || !recipeContent.trim()) return;
    begin('generate');
    try {
      const result = await apiService.post<{ data: { image_url: string } }>(
        '/api/recipes/generate-image',
        { recipeContent },
        { timeout: AI_TIMEOUT.image }
      );
      const source = result?.data?.image_url;
      if (typeof source !== 'string' || !source.startsWith('https://')) throw new Error('Missing generated image');
      replace(source, true);
    } catch (reason) {
      setError(aiErrorMessage(reason, 'יצירת התמונה נכשלה. אפשר לנסות שוב.') + ' אפשר להעלות תמונה מהמכשיר.');
    } finally {
      finish();
    }
  }

  return (
    <div className="space-y-3">
      {image && (
        <figure className="space-y-2">
          <Image unoptimized width={900} height={600}
            src={image} alt="תצוגה מקדימה של תמונת המתכון"
            className="max-w-full h-auto max-h-80 object-contain mx-auto rounded-xl surface-enter"
          />
          {generated && <figcaption className="text-sm text-center text-secondary-700">המחשה שנוצרה בבינה מלאכותית</figcaption>}
        </figure>
      )}
      <p role="status" className="text-center text-sm text-primary-900 empty:hidden">
        {pending === 'upload' ? 'התמונה נטענת…' : pending === 'generate' ? 'התמונה בהכנה. אפשר להמשיך לערוך את המתכון.' : ''}
      </p>
      {error && <p role="alert" className="text-red-700">{error}</p>}
      <div className="flex flex-wrap justify-center gap-2">
        <input ref={input} type="file" onChange={handleUpload} accept="image/*" className="hidden" disabled={!!pending} />
        <Button type="button" variant="secondary" className="flex-1" disabled={!!pending}
          onClick={() => input.current?.click()}>
          {image ? 'החלף תמונה' : 'העלה תמונה'}
        </Button>
        <Button type="button" variant="secondary" onClick={generate} className="flex-1"
          disabled={!!pending || !recipeContent.trim()} isLoading={pending === 'generate'}>
          צור תמונה עם AI
        </Button>
        {previous && <Button type="button" variant="ghost" disabled={!!pending} onClick={() => {
          onChange(previous.image);
          setGenerated(previous.generated);
          setPrevious(null);
          setError('');
        }}>
          ביטול שינוי התמונה
        </Button>}
      </div>
    </div>
  );
}
