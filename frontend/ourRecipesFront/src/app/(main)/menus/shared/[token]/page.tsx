'use client';

import MealCourseCard from '@/components/menu/MealCourseCard';
import styles from '@/components/menu/Menu.module.css';
import React, { useRef, useState, useCallback, useEffect } from 'react';
import { useParams } from 'next/navigation';
import { menuService } from '@/services/menuService';
import { RecipeService } from '@/services/recipeService';
import { useNotification } from '@/context/NotificationContext';
import Spinner from '@/components/ui/Spinner';
import Modal from '@/components/Modal';
import RecipeDisplay from '@/components/RecipeDisplay';
import type { Menu } from '@/types';
import type { SerializedRecipe } from '@/lib/serializers/recipeTypes';

export default function SharedMenuPage() {
  const params = useParams();
  const { addNotification } = useNotification();

  const shareToken = params.token as string;

  const [menu, setMenu] = useState<Menu | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>('');
  const [viewingRecipe, setViewingRecipe] = useState<SerializedRecipe | null>(null);
  const [loadingRecipe, setLoadingRecipe] = useState<boolean>(false);
  const [loadingMessage, setLoadingMessage] = useState<string>('טוען תפריט...');

  const loadSharedMenu = useCallback(async () => {
    setLoading(true);
    setError('');
    setLoadingMessage('טוען תפריט...');

    try {
      const response = await menuService.getSharedMenu(shareToken);

      if (response.menu) {
        setMenu(response.menu);
      } else {
        setError('תפריט לא נמצא או לא שותף');
      }
    } catch (err: any) {
      console.error('Error loading shared menu:', err);

      // No cold-start wording any more: the API is serverless and same-origin
      // (ARCHITECTURE §3) — a slow response is a real failure, not a sleeping host.
      let errorMessage = err.status === 404 ? 'הקישור אינו תקף או שהשיתוף בוטל' : 'שגיאה בטעינת התפריט';
      if (err.name === 'TimeoutError' || err.status === 408) {
        errorMessage = 'הבקשה ארכה זמן רב מדי. אנא רענן את הדף ונסה שוב.';
      } else if (err.status === 502 || err.status === 504) {
        errorMessage = 'השרת לא הגיב. אנא רענן את הדף ונסה שוב.';
      } else if (err.name === 'NetworkError' || err.status === 503) {
        errorMessage = 'בעיית תקשורת עם השרת. אנא בדוק את החיבור לאינטרנט ונסה שוב.';
      }

      console.error('💥 שגיאה בטעינת תפריט משותף:', {
        errorName: err?.name,
        errorStatus: err?.status,
        errorMessage: err?.message,
        chosenMessage: errorMessage
      });

      setError(errorMessage);
    } finally {
      setLoading(false);
    }
  }, [shareToken]);

  useEffect(() => {
    if (shareToken) {
      loadSharedMenu();
    }
  }, [loadSharedMenu, shareToken]);

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('he-IL', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
  };

  const getDietaryLabel = (type?: string) => {
    const labels = {
      meat: 'בשרי',
      dairy: 'חלבי',
      pareve: 'פרווה',
    };
    return type ? labels[type as keyof typeof labels] || type : 'כללי';
  };

  // Menu rows carry the DB primary key (`recipe_id`), but every recipe endpoint
  // is keyed by `telegram_id` — so the lookup uses the embedded summary's id.
  const recipeRequest = useRef(0);
  const handleRecipeClick = async (telegramId?: number) => {
    if (!telegramId) {
      addNotification({ message: 'המתכון אינו זמין', type: 'error' });
      return;
    }

    const request = ++recipeRequest.current;
    setLoadingRecipe(true);

    try {
      const recipe = await RecipeService.fetchShared(telegramId, { 'X-Menu-Share': shareToken });
      if (request === recipeRequest.current) setViewingRecipe(recipe);
    } catch (error: any) {
      if (request !== recipeRequest.current) return;
      console.error('Error loading recipe:', error);

      let errorMessage = 'שגיאה בטעינת המתכון';
      if (error.status === 404) {
        errorMessage = 'מתכון לא נמצא';
      } else if (error.name === 'TimeoutError' || error.status === 408) {
        errorMessage = 'הבקשה ארכה זמן רב מדי. אנא נסה שוב.';
      } else if (error.name === 'NetworkError' || error.status === 503) {
        errorMessage = 'בעיית תקשורת עם השרת. אנא בדוק את החיבור לאינטרנט ונסה שוב.';
      }

      addNotification({ message: errorMessage, type: 'error' });
    } finally {
      if (request === recipeRequest.current) setLoadingRecipe(false);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col justify-center items-center h-full gap-4">
        <Spinner />
        <p className="text-center text-secondary-700 text-sm">
          {loadingMessage}
        </p>
      </div>
    );
  }

  if (error || !menu) {
    return (
      <div className="flex flex-col justify-center items-center h-full p-6">
        <div className="text-6xl mb-4">🔒</div>
        <h2 className="text-2xl font-bold text-gray-800 mb-2">
          {error || 'תפריט לא נמצא'}
        </h2>
        <p className="text-gray-600">
          התפריט אינו זמין או שהקישור אינו תקף
        </p>
        <button className="text-primary-900 underline py-3" onClick={loadSharedMenu}>ניסיון חוזר</button>
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto bg-gray-50">
      <div className={`${styles.surface} ${styles.arrive} max-w-4xl mx-auto p-3 sm:p-6`}>
        {/* Shared indicator */}
      <div className="bg-primary-50 border border-primary-200 rounded-lg p-4 mb-6">
        <p className="text-primary-900">
          תפריט משותף לצפייה בלבד
        </p>
      </div>

      {/* Header */}
      <div className="bg-white rounded-2xl shadow-warm p-4 sm:p-6 mb-6">
        <h1 className="text-2xl sm:text-3xl font-bold text-gray-800 mb-2">
          {menu.name}
        </h1>
        {menu.description && (
          <p className="text-gray-600 mb-4">
            {menu.description}
          </p>
        )}

        <div className="flex flex-wrap gap-4 text-sm text-gray-600">
          {menu.event_type && (
            <div>
              <span className="font-semibold">סוג אירוע:</span> {menu.event_type}
            </div>
          )}
          <div>
            <span className="font-semibold">סועדים:</span> {menu.total_servings}
          </div>
          {menu.dietary_type && (
            <div>
              <span className="font-semibold">כשרות:</span>{' '}
              {getDietaryLabel(menu.dietary_type)}
            </div>
          )}
          <div>
            <span className="font-semibold">נוצר:</span> {formatDate(menu.created_at)}
          </div>
        </div>

        {menu.ai_reasoning && (
          <div className="mt-4 p-3 bg-primary-50 rounded-md">
            <p className="text-sm text-primary-900">
              <span className="font-semibold">💡 למה בחרנו ככה?</span>{' '}
              {menu.ai_reasoning}
            </p>
          </div>
        )}
      </div>

      {/* Meals */}
      {menu.meals && menu.meals.length > 0 ? (
        <div className="space-y-6">
          {menu.meals.map((meal) => (
            <div
              key={meal.id}
              className="bg-white rounded-2xl shadow-warm p-4 sm:p-6"
            >
              <h2 className="text-2xl font-bold text-gray-800 mb-4">
                {meal.meal_type}
                {meal.meal_time && (
                  <span className="text-sm text-gray-500 mr-2">
                    ({meal.meal_time})
                  </span>
                )}
              </h2>

              {meal.notes && (
                <p className="text-gray-600 mb-4">
                  {meal.notes}
                </p>
              )}

              <div className="space-y-4">
                {meal.recipes && meal.recipes.length > 0 ? (
                  meal.recipes.map((mealRecipe) => (
                    <MealCourseCard key={mealRecipe.id} course={mealRecipe} onOpenRecipe={handleRecipeClick} />
                  ))
                ) : (
                  <p className="text-gray-500">
                    אין מתכונים בארוחה זו
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="bg-white rounded-2xl shadow-warm p-4 sm:p-6">
          <p className="text-gray-500 text-center">
            אין ארוחות בתפריט זה
          </p>
        </div>
      )}
      </div>

      {/* Recipe View Modal */}
      <Modal
        isOpen={!!viewingRecipe || loadingRecipe}
        onClose={() => {
          recipeRequest.current++;
          setLoadingRecipe(false);
          setViewingRecipe(null);
        }}
        title="מתכון מהתפריט"
      >
        {loadingRecipe && (
          <div className="flex flex-col justify-center items-center p-8 gap-4">
            <Spinner />
            <p className="text-center text-secondary-700 text-sm">
              טוען מתכון...
            </p>
          </div>
        )}

        {viewingRecipe && !loadingRecipe && (
          <RecipeDisplay recipe={viewingRecipe} />
        )}
      </Modal>
    </div>
  );
}
