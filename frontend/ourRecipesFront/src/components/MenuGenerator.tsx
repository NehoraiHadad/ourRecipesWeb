import styles from './menu/Menu.module.css';
import RecipePicker from './menu/RecipePicker';
import React, { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { menuService } from '@/services/menuService';
import { useNotification } from '@/context/NotificationContext';
import { Button } from '@/components/ui/Button';
import Spinner from '@/components/ui/Spinner';
import MenuPreferences from '@/components/menu/MenuPreferences';
import MealCourseCard from '@/components/menu/MealCourseCard';
import type { DietaryType, MenuGenerationRequest, MenuPreview, RecipeSummary } from '@/types';
import {
  SparklesIcon,
  LightbulbIcon,
  RefreshIcon,
  CheckIcon,
  XIcon,
} from '@/components/ui/icons';
import { ClockIcon } from '@/components/ui/ClockIcon';

interface MenuGeneratorProps {
  onMenuCreated?: (menuId: number) => void;
}

const MenuGenerator: React.FC<MenuGeneratorProps> = ({ onMenuCreated }) => {
  const router = useRouter();
  const { addNotification } = useNotification();

  // Form state
  const [name, setName] = useState<string>('');
  const [eventType, setEventType] = useState<string>('שבת');
  const [servings, setServings] = useState<number>(4);
  const [dietaryType, setDietaryType] = useState<DietaryType | ''>('');
  const [mealTypes, setMealTypes] = useState<string[]>(['ארוחת ערב שבת']);
  const [specialRequests, setSpecialRequests] = useState<string>('');
  const [description, setDescription] = useState<string>('');

  // Loading state
  const [loading, setLoading] = useState<boolean>(false);
  const saveId = useRef<string>();
  const [saving, setSaving] = useState<boolean>(false);
  const [error, setError] = useState<string>('');

  // Preview state
  const [menuPreview, setMenuPreview] = useState<MenuPreview | null>(null);
  const [previewPreferences, setPreviewPreferences] = useState<MenuGenerationRequest | null>(null);

  // Recipe replacement in preview
  const [replacingRecipe, setReplacingRecipe] = useState<{
    mealIndex: number;
    recipeIndex: number;
    recipeId: number;
  } | null>(null);

  const handleGenerate = async () => {
    // Validation
    if (!name.trim()) {
      setError('נא להזין שם לתפריט');
      return;
    }

    if (!Number.isInteger(servings) || servings < 1 || servings > 50) {
      setError('יש לבחור בין 1 ל־50 סועדים');
      return;
    }
    if (mealTypes.length === 0) {
      setError('נא לבחור לפחות ארוחה אחת');
      return;
    }

    setLoading(true);
    setError('');
    setMenuPreview(null);

    try {
      const request: MenuGenerationRequest = {
        name: name.trim(),
        event_type: eventType,
        servings,
        dietary_type: dietaryType || undefined,
        meal_types: mealTypes,
        special_requests: specialRequests.trim() || undefined,
        description: description.trim() || undefined,
      };

      // Generate PREVIEW first (not saved yet)
      const response = await menuService.generateMenuPreview(request);

      if (response.preview) {
        saveId.current = crypto.randomUUID?.();
        setMenuPreview(response.preview);
        setPreviewPreferences(request);

      } else {
        throw new Error('No preview returned from server');
      }
    } catch (err: any) {
      console.error('Error generating menu preview:', err);

      let errorMessage = 'שגיאה ביצירת התפריט';

      // Handle specific error types
      if (err.message?.includes('timeout') || err.message?.includes('took too long')) {
        errorMessage = 'יצירת התפריט לוקחת זמן רב. נסה שוב.';
      } else if (err.message?.includes('Not enough recipes')) {
        errorMessage = 'אין מספיק מתכונים במאגר כדי ליצור תפריט. נדרשים לפחות 5 מתכונים.';
      } else if (err.message) {
        errorMessage = err.message;
      }

      setError(errorMessage);
      addNotification({ message: errorMessage, type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmAndSave = async () => {
    if (!menuPreview || !previewPreferences) {
      return;
    }

    setSaving(true);
    setError('');

    try {
      const response = await menuService.saveMenu(menuPreview, {
        ...previewPreferences, name: name.trim(), description: description.trim() || undefined
      }, saveId.current);

      if (response.menu) {
        addNotification({ message: 'התפריט נשמר בהצלחה!', type: 'success' });

        if (onMenuCreated) {
          onMenuCreated(response.menu.id);
        } else {
          // Navigate to the menu display page
          router.push(`/menus/${response.menu.id}`);
        }
      } else {
        throw new Error('No menu returned from server');
      }
    } catch (err: any) {
      console.error('Error saving menu:', err);
      setError('לא הצלחנו לאשר את השמירה. בדקו בתפריטים שלי לפני ניסיון נוסף.');
      addNotification({ message: 'שגיאה בשמירת התפריט', type: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const handleCancelPreview = () => {
    setMenuPreview(null);
    setPreviewPreferences(null);
    setReplacingRecipe(null);
  };

  // Handle opening recipe replacement modal in preview
  const handleReplaceInPreview = (mealIndex: number, recipeIndex: number, recipeId: number) => {
    setReplacingRecipe({ mealIndex, recipeIndex, recipeId });
  };

  const handleConfirmReplacement = (newRecipeId: number, newRecipeData: RecipeSummary) => {
    if (!replacingRecipe || !menuPreview) return;

    const { mealIndex, recipeIndex } = replacingRecipe;

    // Create a deep copy of the menu preview
    const updatedPreview: MenuPreview = JSON.parse(JSON.stringify(menuPreview));

    // Update the recipe at the specified position
    updatedPreview.meals[mealIndex].recipes[recipeIndex] = {
      ...updatedPreview.meals[mealIndex].recipes[recipeIndex],
      ai_reason: undefined,
      recipe_id: newRecipeId,
      recipe: newRecipeData
    };

    // Update state
    updatedPreview.ai_reasoning = undefined;
    setMenuPreview(updatedPreview);
    setReplacingRecipe(null);

    addNotification({ message: 'המתכון הוחלף בהצלחה!', type: 'success' });
  };

  return (
    <div className={`${styles.surface} max-w-2xl mx-auto p-4 sm:p-7 bg-white rounded-xl shadow-[0_3px_16px_#243a3409]`}>
      <div className="flex items-center gap-2 mb-3 text-sm text-primary-900" aria-label="שלבי תכנון התפריט">
        <span aria-current={!menuPreview ? 'step' : undefined} className={!menuPreview ? 'font-medium' : ''}>1 · העדפות</span>
        <span aria-hidden="true" className="h-px bg-primary-300 flex-1" />
        <span aria-current={menuPreview ? 'step' : undefined} className={menuPreview ? 'font-medium' : ''}>2 · בדיקה ושמירה</span>
      </div>
      <h1 className="recipe-heading mb-5">
        יצירת תפריט חדש
      </h1>

      {error && (
        <div role="alert" className="mb-4 p-3 bg-red-100 text-red-700 rounded">
          {error}
        </div>
      )}

      <div className="space-y-4">
        {menuPreview && <div role="status" className="rounded-lg bg-primary-50 p-3 text-primary-900">
          אפשר לעדכן שם ותיאור. כדי לשנות את הרכב הארוחות, בחרו
          <button className="font-semibold underline mx-1" disabled={saving} onClick={handleCancelPreview}>עריכת העדפות</button>
        </div>}
        <MenuPreferences
          name={name} setName={setName} description={description} setDescription={setDescription}
          eventType={eventType} setEventType={setEventType} servings={servings} setServings={setServings}
          dietaryType={dietaryType} setDietaryType={setDietaryType} mealTypes={mealTypes} setMealTypes={setMealTypes}
          specialRequests={specialRequests} setSpecialRequests={setSpecialRequests}
          busy={loading || saving} locked={!!menuPreview}
        />
        {!menuPreview && <Button
          onClick={handleGenerate}
          disabled={loading || saving || !name.trim() || !Number.isInteger(servings) || servings < 1 || servings > 50 || mealTypes.length === 0}
          variant="primary"
          size="lg"
          className="w-full"
        >
          {loading ? (
            <div className="flex items-center justify-center gap-2">
              <Spinner size="sm" />
              <span>מייצר תפריט...</span>
            </div>
          ) : (
            'צור תפריט (תצוגה מקדימה)'
          )}
        </Button>}
      </div>

      {loading && (
        <div role="status" className="mt-4 p-4 bg-primary-50 rounded-lg border border-primary-200">
          <p className="text-sm text-primary-900 font-medium flex items-center gap-2">
            <SparklesIcon size="sm" />
            מחפשים בספר המתכונים הצעות שמתאימות להעדפות שלך…
          </p>
          <p className="text-xs text-primary-900 mt-2 flex items-center gap-2">
            <ClockIcon className="w-3 h-3" />
            התכנון עשוי להימשך עד דקה
          </p>
        </div>
      )}

      {/* Preview Section */}
      {menuPreview && !loading && (
        <div className={`${styles.arrive} mt-4 border-t pt-5`}>
          <h3 className="text-xl font-bold mb-4 text-secondary-800">
            תצוגה מקדימה
          </h3>

          <p className="text-sm text-secondary-700 mb-4">התפריט הוצע בעזרת בינה מלאכותית. לפני שמירה, בדקו את המצרכים ואת ההתאמה לאלרגיות ולכשרות.</p>
          <div className="space-y-4 mb-6">
            {menuPreview.meals?.map((meal, index) => (
              <div key={index} className="bg-secondary-50 rounded-xl p-3 sm:p-5">
                <h4 className="text-xl font-bold text-secondary-800 mb-4">
                  {meal.meal_type}
                  {meal.meal_time && (
                    <span className="text-sm text-secondary-700 mr-2">
                      ({meal.meal_time})
                    </span>
                  )}
                </h4>

                <div className="space-y-4">
                  {meal.recipes?.map((course, rIndex) => (
                    <MealCourseCard
                      key={rIndex}
                      course={course}
                      // A new tab, not navigation: the preview is unsaved and
                      // leaving the page would discard it.
                      onOpenRecipe={(telegramId) =>
                        telegramId
                          ? window.open(`/recipe/${telegramId}`, '_blank', 'noopener,noreferrer')
                          : addNotification({ message: 'המתכון אינו זמין', type: 'error' })
                      }
                      actions={
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={saving}
                          onClick={() => handleReplaceInPreview(index, rIndex, course.recipe_id)}
                        >
                          <RefreshIcon size="sm" className="ml-1" />
                          החלף
                        </Button>
                      }
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>

          {menuPreview.ai_reasoning && (
            <div className="bg-primary-50 rounded-lg p-4 mb-6 border border-primary-200">
              <p className="text-sm text-primary-900 flex items-start gap-2">
                <LightbulbIcon size="sm" className="flex-shrink-0 mt-0.5" />
                <span>
                  <span className="font-semibold">למה בחרנו ככה?</span> {menuPreview.ai_reasoning}
                </span>
              </p>
            </div>
          )}

          {/* Confirm/Cancel buttons */}
          <div className="flex flex-col sm:flex-row gap-3">
            <Button
              onClick={handleConfirmAndSave}
              disabled={saving || !name.trim()}
              variant="primary"
              size="lg"
              className="flex-1"
            >
              {saving ? (
                <div className="flex items-center justify-center gap-2">
                  <Spinner size="sm" />
                  <span>שומר...</span>
                </div>
              ) : (
                <>
                  <CheckIcon size="sm" className="ml-1" />
                  אשר ושמור את התפריט
                </>
              )}
            </Button>
            <Button
              onClick={handleCancelPreview}
              disabled={saving}
              variant="secondary"
              size="lg"
              className="flex-1"
            >
              <XIcon size="sm" className="ml-1" />
              בטל וצור מחדש
            </Button>
          </div>

          <p className="text-xs text-secondary-700 mt-4 text-center flex items-center justify-center gap-1">
            <LightbulbIcon size="xs" />
            לחץ על ״החלף״ כדי להחליף מתכון לפני השמירה
          </p>
        </div>
      )}

      {replacingRecipe && (
        <RecipePicker onClose={() => setReplacingRecipe(null)}
          onPick={recipe => handleConfirmReplacement(recipe.id, recipe)} />
      )}
    </div>
  );
};

export default MenuGenerator;
