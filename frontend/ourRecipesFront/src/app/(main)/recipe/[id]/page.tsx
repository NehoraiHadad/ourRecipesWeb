'use client';

import React, { useState, useCallback, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { RecipeService } from '@/services/recipeService';
import { Button } from '@/components/ui/Button';
import RecipeDisplay from '@/components/RecipeDisplay';
import Modal from '@/components/Modal';
import Spinner from '@/components/ui/Spinner';
import type { SerializedRecipe } from '@/lib/serializers/recipeTypes';

export default function RecipeDetailPage() {
  const params = useParams();
  const router = useRouter();
  const request = React.useRef(0);

  const recipeId = /^-?\d+$/.test(String(params.id)) ? Number(params.id) : NaN;

  const [recipe, setRecipe] = useState<SerializedRecipe | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>('');
  const [canRetry, setCanRetry] = useState(false);

  const loadRecipe = useCallback(async () => {
    const id = ++request.current;
    setLoading(true);
    setCanRetry(false);
    setError('');

    try {
      const key = new URLSearchParams(window.location.hash.slice(1)).get('share');
      const loaded = key
        ? await RecipeService.fetchShared(recipeId, { 'X-Recipe-Share': key })
        : await RecipeService.fetchRecipe(recipeId);

      if (id !== request.current) return;
      if (loaded) {
        setRecipe(loaded);
      } else {
        setError('מתכון לא נמצא');
      }
    } catch (err: any) {
      if (id !== request.current) return;
      setCanRetry(!err.status || err.status === 408 || err.status >= 500);

      let errorMessage = 'שגיאה בטעינת המתכון';
      if (err.status === 401) {
        errorMessage = 'יש להיכנס לספר המתכונים או לבקש קישור שיתוף חדש';
      } else if (err.status === 404) {
        errorMessage = 'המתכון אינו זמין או שהקישור פג לאחר עדכון';
      } else if (err.name === 'TimeoutError' || err.status === 408) {
        errorMessage = 'הבקשה ארכה זמן רב מדי. אנא נסה שוב.';
      } else if (err.name === 'NetworkError' || err.status === 503) {
        errorMessage = 'בעיית תקשורת עם השרת. אנא בדוק את החיבור לאינטרנט ונסה שוב.';
      }

      setError(errorMessage);
    } finally {
      if (id === request.current) setLoading(false);
    }
  }, [recipeId]);

  const invalidate = useCallback(() => { request.current++; }, []);
  useEffect(() => {
    if (Number.isSafeInteger(recipeId) && recipeId !== 0) {
      loadRecipe();
    } else {
      setCanRetry(false);
      setLoading(false);
      setError("קישור לא תקין למתכון");
    }
    return invalidate;
  }, [invalidate, loadRecipe, recipeId]);

  const handleClose = () => {
    if (document.referrer.startsWith(window.location.origin + '/') && window.history.length > 1) router.back();
    else router.replace('/');
  };

  if (loading) {
    return (
      <Modal isOpen={true} onClose={handleClose} size="md" title="מתכון">
        <div className="flex flex-col items-center justify-center py-8 px-4">
          <Spinner />
          <p role="status" className="mt-4 text-center text-secondary-700 text-sm">
            טוען מתכון...
          </p>
        </div>
      </Modal>
    );
  }

  if (error || !recipe) {
    return (
      <Modal
        isOpen={true}
        onClose={handleClose}
        size="md"
        title="לא הצלחנו לפתוח את המתכון"
      >
        <div className="text-center py-4">
          <p role="alert" className="text-lg text-secondary-700">
            {error || 'מתכון לא נמצא'}
          </p>
          <div className="mt-5 flex justify-center gap-3 flex-wrap">
            {canRetry && <Button onClick={loadRecipe}>ניסיון חוזר</Button>}
            <Button variant="secondary" onClick={handleClose}>חזרה</Button>
          </div>
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      isOpen={true}
      onClose={handleClose}
      size="lg"
      title="מתכון"
      contentClassName="!p-0"
    >
      <RecipeDisplay recipe={recipe} />
    </Modal>
  );
}
