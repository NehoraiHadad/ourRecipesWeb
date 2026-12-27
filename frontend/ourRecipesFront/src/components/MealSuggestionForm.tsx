import { AI_TIMEOUT, aiErrorMessage } from '@/services/aiFeedback';
import React, { useEffect, useRef, useState, ChangeEvent } from "react";
import RecipeDisplay from "./RecipeDisplay";
import RawRecipeView from "@/components/recipe/RawRecipeView";
import { hasStructuredContent } from "@/lib/recipes/recipeView";
import { useAuthContext } from "../context/AuthContext";
import { useNotification } from '@/context/NotificationContext'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { FeatureIndicator } from '@/components/ui/FeatureIndicator';
import { apiService } from '@/services/apiService';
import { RecipeService } from '@/services/recipeService';
import type { SerializedRecipe } from '@/lib/serializers/recipeTypes';

type MealType = "ארוחת בוקר" | "ארוחת צהריים" | "ארוחת ערב" | "חטיף";

const MealSuggestionForm: React.FC = () => {
  const { authState } = useAuthContext();
  const [ingredients, setIngredients] = useState<string>("");
  const [mealType, setMealType] = useState<MealType>("ארוחת בוקר");
  const [quickPrep, setQuickPrep] = useState<boolean>(false);
  const [childFriendly, setChildFriendly] = useState<boolean>(false);
  const [additionalRequests, setAdditionalRequests] = useState<string>("");
  const [photoRequested, setPhotoRequested] = useState<boolean>(false);
  const [recipe, setRecipe] = useState<SerializedRecipe | null>(null);
  const [loadingRecipe, setLoadingRecipe] = useState<boolean>(false);
  const [loadingPhoto, setLoadingPhoto] = useState<boolean>(false);
  const [recipeText, setRecipeText] = useState<string>("");
  const [savingRecipe, setSavingRecipe] = useState<boolean>(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  /** The exact text that was last saved — refining produces new text, which may be saved again. */
  const [savedText, setSavedText] = useState<string | null>(null);
  const [error, setError] = useState<string>("");
  const { addNotification } = useNotification()
  const [refinementRequest, setRefinementRequest] = useState<string>("");
  const [refinementHistory, setRefinementHistory] = useState<string[]>([]);

  const refinementCount = refinementHistory.length;
  const [photoError, setPhotoError] = useState('');
  const photoRequest = useRef(0);
  const recipeRequest = useRef(0);

  // A dismissed suggestion must not start a second, billable photo request.
  useEffect(() => () => {
    recipeRequest.current++;
    photoRequest.current++;
  }, []);

  const progress = loadingRecipe && (
    <div className="mt-3 flex flex-wrap items-center gap-2 text-primary-900">
      <p role="status">{recipe ? 'מעדכנים את ההצעה לפי הבקשה…' : 'מכינים הצעה לפי ההעדפות שבחרתם…'}</p>
      <Button type="button" variant="secondary" size="sm" onClick={() => {
        recipeRequest.current++;
        setLoadingRecipe(false);
      }}>הפסקת המתנה</Button>
    </div>
  );

  // A refinement can finish while the earlier photo is still being made.
  // Never apply a late photo (or error) to the replacement recipe.
  async function fetchPhoto(text: string) {
    const request = ++photoRequest.current;
    setLoadingPhoto(true);
    setPhotoError('');
    try {
      const response = await apiService.post<{ data: { image_url: string } }>(
        "/api/recipes/generate-image", { recipeContent: text }, { timeout: AI_TIMEOUT.image }
      );
      const imageUrl = response?.data?.image_url;
      if (typeof imageUrl !== 'string' || !imageUrl.startsWith('https://')) throw new Error('Missing photo');
      if (request === photoRequest.current) {
        setRecipe(prev => prev ? { ...prev, image_url: imageUrl } : prev);
      }
    } catch (reason) {
      if (request === photoRequest.current) setPhotoError(aiErrorMessage(reason, 'יצירת התמונה נכשלה.'));
    } finally {
      if (request === photoRequest.current) setLoadingPhoto(false);
    }
  }

  async function requestRecipe(refine: boolean) {
    if (loadingRecipe || savingRecipe) return;
    if (refine && (!refinementRequest.trim() || refinementCount >= 3)) return;
    if (refine && refinementRequest.trim().length > 4000) {
      setError('בקשת השיפור יכולה להכיל עד 4,000 תווים.');
      return;
    }
    if (!refine && (ingredients.trim().length > 4000 || additionalRequests.trim().length > 2000)) {
      setError('אפשר להזין עד 4,000 תווים ברכיבים ועד 2,000 תווים בבקשות נוספות.');
      return;
    }
    const request = ++recipeRequest.current;
    setLoadingRecipe(true);
    setError('');
    try {
      const response = await apiService.post<{ data: { message: string; recipe: SerializedRecipe } }>(
        refine ? "/api/recipes/refine" : "/api/recipes/suggest",
        refine ? { recipeText, refinementRequest: refinementRequest.trim() } :
          { ingredients, mealType, quickPrep, childFriendly, additionalRequests },
        { timeout: AI_TIMEOUT.text }
      );
      if (request !== recipeRequest.current) return;
      const result = response?.data;
      if (typeof result?.message !== 'string' || !result.message.trim() ||
          !Array.isArray(result.recipe?.ingredients) || !result.recipe.raw_content?.trim()) {
        throw new Error('Missing recipe');
      }

      setRecipeText(result.message);
      setRecipe(result.recipe);
      setSaveMessage(null);
      if (refine) {
        setRefinementHistory(prev => [...prev, refinementRequest.trim()]);
        setRefinementRequest('');
      }
      if (photoRequested) void fetchPhoto(result.message);
    } catch (reason) {
      if (request !== recipeRequest.current) return;
      const message = aiErrorMessage(reason, refine ? 'השיפור נכשל.' : 'יצירת ההצעה נכשלה. אפשר לנסות שוב.');
      setError(refine ? message + ' המתכון ובקשת השיפור עדיין כאן.' : message);
    } finally {
      if (request === recipeRequest.current) setLoadingRecipe(false);
    }
  }

  const handleMealTypeChange = (event: ChangeEvent<HTMLSelectElement>) => {
    setMealType(event.target.value as MealType);
  };

  const handleCancel = () => {
    photoRequest.current++;
    setPhotoError('');
    setLoadingPhoto(false);
    setRecipeText("");
    setIngredients("");
    setMealType("ארוחת בוקר");
    setQuickPrep(false);
    setChildFriendly(false);
    setAdditionalRequests("");
    setPhotoRequested(false);
    setRecipe(null);
    setError("");
    setRefinementRequest("");
    setRefinementHistory([]);
    setSaveMessage(null);
    setSavedText(null);
  };

  // Save via `POST /api/recipes` — a plain DB write (Flask's `POST /send_recipe` was merged in).
  const saveRecipe = async (data: { newText: string; image?: string | null }) => {
    if (loadingRecipe || loadingPhoto || savingRecipe || savedText === data.newText) return;
    setSavingRecipe(true);
    try {
      await RecipeService.addRecipe(data);
      setSavedText(data.newText);
      setSaveMessage("המתכון נשמר בהצלחה בספר המתכונים");
    } catch (error) {
      console.error("Error saving recipe:", error);
      addNotification({ message: 'שגיאה בשמירת המתכון', type: 'error', duration: 5000 });
    } finally {
      setSavingRecipe(false);
    }
  };

  return (
    <div className="w-full">
      {recipe ? (
        <div className="space-y-4">
          <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-950">
            הצעה שנוצרה ב־AI. בדקו כמויות, אלרגנים והתאמה לדרישות שלכם לפני הבישול.
          </p>
          {loadingPhoto && (
            <div className="flex flex-wrap items-center gap-3 bg-primary-50 rounded-lg p-3 text-primary-900">
              <span className="inline-block h-4 w-4 shrink-0 border-2 border-current border-t-transparent rounded-full motion-safe:animate-spin" aria-hidden="true" />
              <span role="status">התמונה בהכנה. אפשר בינתיים לקרוא את המתכון או לבקש שיפור.</span>
              <Button type="button" variant="secondary" size="sm" disabled={loadingRecipe}
                onClick={() => {
                  photoRequest.current++;
                  setLoadingPhoto(false);
                  setPhotoRequested(false);
                }}>המשך בלי תמונה</Button>
            </div>
          )}
          {photoError && (
            <div className="flex flex-wrap items-center gap-2 p-3 rounded-lg bg-amber-50 text-amber-950">
              <p role="alert">{photoError} המתכון זמין גם בלעדיה.</p>
              {savedText !== recipeText && <Button type="button" variant="secondary" disabled={loadingRecipe || savingRecipe}
                onClick={() => void fetchPhoto(recipeText)}>ניסיון נוסף לתמונה</Button>}
            </div>
          )}
          {hasStructuredContent(recipe) ? (
            <RecipeDisplay recipe={recipe} />
          ) : (
            <RawRecipeView title={recipe.title} text={recipe.raw_content} image={recipe.image_url} />
          )}

          {/* Recipe Refinement Form */}
          <div className="mt-4 space-y-4">
            {refinementHistory.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-sm font-medium text-secondary-700">היסטוריית שיפורים:</h3>
                <div className="space-y-1">
                  {refinementHistory.map((request, index) => (
                    <div key={index} className="text-sm text-secondary-600 bg-secondary-50 p-2 rounded-md">
                      {index + 1}. {request}
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-col space-y-2">
              <div className="flex justify-between items-center">
                <label htmlFor="refinement" className="text-sm font-medium text-secondary-700">
                  רוצה לשפר את המתכון? ספר לי איך
                </label>
                <span className="text-sm text-secondary-500">
                  {refinementCount}/3 שיפורים
                </span>
              </div>
              <Input
                onKeyDown={event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); void requestRecipe(true); } }}
                id="refinement"
                value={refinementRequest}
                onChange={(e) => setRefinementRequest(e.target.value)}
                placeholder="לדוגמה: תוסיף יותר ירקות, הפוך אותו לטבעוני, הפחת את הכמויות..."
                className="w-full"
                disabled={loadingRecipe || savingRecipe || refinementCount >= 3}
              />
            </div>
            {error && <p role="alert" className="text-red-700">{error}</p>}
            {progress}
            <div className="flex flex-wrap justify-between gap-3">
              <Button
                variant="secondary"
                disabled={loadingRecipe || savingRecipe}
                onClick={handleCancel}
                className="flex-1"
              >
                מתכון חדש
              </Button>
              <Button
                variant="primary"
                onClick={() => void requestRecipe(true)}
                isLoading={loadingRecipe}
                disabled={savingRecipe || !refinementRequest.trim() || refinementCount >= 3}
                className="flex-1"
              >
                שפר מתכון {refinementCount < 3 ? "" : "(הגעת למקסימום)"}
              </Button>
              {authState.canEdit && (
                <Button
                  variant="primary"
                  onClick={() => saveRecipe({
                    newText: recipeText,
                    image: recipe.image_url,
                  })}
                  isLoading={savingRecipe}
                  disabled={loadingRecipe || loadingPhoto || recipeText === savedText}
                  className="flex-1"
                >
                  {recipeText === savedText ? "נשמר ✓" : "שמור מתכון"}
                </Button>
              )}
            </div>
            {saveMessage && (
              <p role="status" className="surface-enter text-primary-900">{saveMessage}</p>
            )}
          </div>
        </div>
      ) : (
        <form onSubmit={event => { event.preventDefault(); void requestRecipe(false); }}>
          <fieldset disabled={loadingRecipe} className="space-y-4 min-w-0">
            {/* Meal Type Selection */}
            <div className="space-y-1.5">
              <label htmlFor="mealType" className="block text-sm font-medium text-secondary-700">
                סוג הארוחה
              </label>
              <select
                required
                id="mealType"
                value={mealType}
                onChange={handleMealTypeChange}
                className="w-full px-3 py-2 text-secondary-900 bg-white border border-secondary-200
                         rounded-lg focus:ring-2 focus:ring-primary-900 focus:border-primary-300
                         transition-colors duration-200"
              >
                <option value="ארוחת בוקר">ארוחת בוקר</option>
                <option value="ארוחת צהריים">ארוחת צהריים</option>
                <option value="ארוחת ערב">ארוחת ערב</option>
                <option value="חטיף">חטיף</option>
              </select>
            </div>

            {/* Preferences */}
            <div className="flex flex-wrap gap-3">
              <label className="flex items-center gap-2 px-3 py-1.5 bg-secondary-50 rounded-lg
                             hover:bg-secondary-100 transition-colors duration-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={quickPrep}
                  onChange={(e) => setQuickPrep(e.target.checked)}
                  className="w-4 h-4 text-primary-500 border-secondary-300 rounded
                           focus:ring-primary-900 transition-colors duration-200"
                />
                <span className="text-sm text-secondary-700">הכנה מהירה</span>
              </label>
              <label className="flex items-center gap-2 px-3 py-1.5 bg-secondary-50 rounded-lg
                             hover:bg-secondary-100 transition-colors duration-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={childFriendly}
                  onChange={(e) => setChildFriendly(e.target.checked)}
                  className="w-4 h-4 text-primary-500 border-secondary-300 rounded
                           focus:ring-primary-900 transition-colors duration-200"
                />
                <span className="text-sm text-secondary-700">ידידותי לילדים</span>
              </label>
            </div>

            {/* Ingredients Input */}
            <div className="space-y-1.5">
              <label htmlFor="ingredients" className="block text-sm font-medium text-secondary-700">
                רכיבים זמינים
              </label>
              <input
                type="text"
                id="ingredients"
                value={ingredients}
                onChange={(e) => setIngredients(e.target.value)}
                placeholder="הכנס רכיבים מופרדים בפסיקים"
                className="w-full px-3 py-2 text-secondary-900 bg-white border border-secondary-200
                         rounded-lg focus:ring-2 focus:ring-primary-900 focus:border-primary-300
                         transition-colors duration-200"
              />
            </div>

            {/* Additional Requests */}
            <div className="space-y-1.5">
              <label htmlFor="additionalRequests" className="block text-sm font-medium text-secondary-700">
                בקשות נוספות
              </label>
              <textarea
                id="additionalRequests"
                value={additionalRequests}
                onChange={(e) => setAdditionalRequests(e.target.value)}
                placeholder="הכנס כל בקשה או העדפה נוספת כאן"
                rows={2}
                className="w-full px-3 py-2 text-secondary-900 bg-white border border-secondary-200
                         rounded-lg focus:ring-2 focus:ring-primary-900 focus:border-primary-300
                         transition-colors duration-200 resize-none"
              />
            </div>

            {/* Photo Option */}
            <label className="flex items-center gap-2 px-3 py-1.5 bg-secondary-50 rounded-lg
                           hover:bg-secondary-100 transition-colors duration-200 cursor-pointer">
              <input
                type="checkbox"
                checked={photoRequested}
                onChange={(e) => setPhotoRequested(e.target.checked)}
                className="w-4 h-4 text-primary-500 border-secondary-300 rounded
                         focus:ring-primary-900 transition-colors duration-200"
              />
              <span className="text-sm text-secondary-700">הוסף תמונה להצעה</span>
            </label>

          </fieldset>
          {progress}

          {/* Submit Button */}
          <FeatureIndicator
            featureId="ai-recipe"
            className="w-2 h-2"
          >
            <Button
              type="submit"
              variant="primary"
              size="lg"
              isLoading={loadingRecipe}
              className="w-full mt-4"
            >
              קבל הצעת מתכון
            </Button>
          </FeatureIndicator>

          {error && (
            <div role="alert" className="mt-3 px-3 py-2 text-sm text-red-700 bg-red-50 rounded-lg">
              {error}
            </div>
          )}
        </form>
      )}
    </div>
  );
};

export default MealSuggestionForm;
