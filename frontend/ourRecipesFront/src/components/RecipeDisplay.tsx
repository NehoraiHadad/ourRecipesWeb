/**
 * A parsed recipe, rendered straight from the structured contract fields
 * (STRUCTURE_REFACTOR_TASKS.md §D1): title, categories, prep time, difficulty,
 * ingredients and instructions all come from `SerializedRecipe`. The browser
 * never parses recipe text — `RawRecipeView` handles messages the server could
 * not parse.
 */
import Image from 'next/image';
import React, { useEffect, useState } from "react";
import { imageSrc } from '@/utils/imageSrc';
import { useFeatureAnnouncement } from '@/context/FeatureAnnouncementContext';
import CategoryTags from './CategoryTags';
import IngredientListView from './recipe/IngredientListView';
import ServingsMultiplier from './recipe/ServingsMultiplier';
import RecipeTimersPanel from './recipe/RecipeTimersPanel';
import RecipeVoiceGuide from './recipe/RecipeVoiceGuide';
import { activeRecipe } from '@/lib/voice/compactEngine';
import { difficultyLabel } from '@/utils/difficulty';
import type { SerializedRecipe } from '@/lib/serializers/recipeTypes';
import { useAuthContext } from '@/context/AuthContext';
import OfflineRecipeControl from './recipe/OfflineRecipeControl';
import CookingSteps from './recipe/CookingSteps';
import { shareRecipe } from '@/utils/share';
import { Button } from './ui/Button';

interface RecipeDisplayProps {
  recipe: SerializedRecipe;
  onPrepTimeClick?: () => void;
  showTimer?: boolean;
}

const RecipeDisplay: React.FC<RecipeDisplayProps> = ({ recipe, onPrepTimeClick, showTimer }) => {
  const { showFeature } = useFeatureAnnouncement();
  const { authState } = useAuthContext();
  const [scale, setScale] = useState({ key: '', value: 1 });
  const [step, setStep] = useState(0);
  const [localShowTimer, setLocalShowTimer] = useState(false);
  const timerVisible = showTimer ?? localShowTimer;

  const title = recipe.title ?? '';
  const difficulty = difficultyLabel(recipe.difficulty);
  const instructionLines = React.useMemo(
    () => (recipe.instructions ?? '').split('\n').filter(line => line.trim()), [recipe.instructions]);
  const cookingRecipe = React.useMemo(
    () => activeRecipe(recipe.id, title, instructionLines, recipe.ingredients),
    [recipe.id, title, instructionLines, recipe.ingredients]);

  const account = authState.user?.id ?? 'public';
  const stepKey = `cooking:${account}:${recipe.telegram_id}:${recipe.updated_at ?? cookingRecipe.version}`;
  const multiplier = scale.key === stepKey ? scale.value : 1;
  const scaleKey = stepKey + ':scale';
  useEffect(() => {
    let saved = 0;
    try {
      const previous = Number(sessionStorage.getItem(scaleKey));
      if (previous >= 0.5 && previous <= 4) setScale({ key: stepKey, value: previous });
      else setScale({ key: stepKey, value: 1 });
    } catch { setScale({ key: stepKey, value: 1 }); }
    try { saved = Number(sessionStorage.getItem(stepKey)); } catch { /* storage unavailable */ }
    setStep(Number.isInteger(saved) && saved >= 0 && saved < instructionLines.length ? saved : 0);
  }, [stepKey, scaleKey, instructionLines.length]);
  function setMultiplier(value: number) {
    setScale({ key: stepKey, value });
    try { sessionStorage.setItem(scaleKey, String(value)); } catch { /* In-memory only. */ }
  }
  const activeStep = step < instructionLines.length ? step : 0;
  const jump = (next: number) => {
    setStep(next);
    try { sessionStorage.setItem(stepKey, String(next)); } catch { /* storage unavailable */ }
  };

  // Show the timer feature announcement the first time prep time is clicked.
  useEffect(() => {
    if (timerVisible) {
      showFeature({
        id: 'recipe-timer',
        title: 'טיימר חכם למתכונים',
        description: 'אפשר לבחור משך בדקות או להפעיל טיימר לזמן המתנה שזוהה בהוראות.'
      });
    }
  }, [timerVisible, showFeature]);

  return (
    <div className="bg-white rounded-lg overflow-hidden">
      {recipe.image_url && (
        <Image unoptimized width={900} height={900}
          src={imageSrc(recipe.image_url)}
          alt={title}
          className="rounded-lg w-full h-auto mb-4"
        />
      )}
      <div className="px-4 pt-4">
        <div className="flex justify-between items-center gap-2">
          <h2 className="recipe-heading min-w-0 break-words text-right">{title}</h2>
          {(recipe.telegram_id > 0 || recipe.shareProof) && <Button
            variant="ghost"
            onClick={() => shareRecipe(recipe)}
            className="min-w-11 shrink-0 p-1.5 text-secondary-700 hover:bg-secondary-50"
            title="שתף מתכון"
          >
            <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M4 12v8a2 2 0 002 2h12a2 2 0 002-2v-8" strokeLinecap="round" strokeLinejoin="round"/>
              <polyline points="16 6 12 2 8 6" strokeLinecap="round" strokeLinejoin="round"/>
              <line x1="12" y1="2" x2="12" y2="15" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
          </Button>}
        </div>

        <div className="flex flex-col items-start">
          <div className="flex flex-wrap gap-x-4 text-sm text-secondary-700">
            <button
              type="button"
              className={`flex items-center gap-1 min-h-11 cursor-pointer text-primary-900
                ${timerVisible ? 'font-bold' : 'hover:underline'}`}
              onClick={onPrepTimeClick ?? (() => setLocalShowTimer(prev => !prev))}
              title="לחץ להפעלת טיימר"
              aria-expanded={timerVisible}
            >
              <span aria-hidden="true">⏱️</span>
              <span className="break-words">{recipe.preparation_time ? recipe.preparation_time + ' דקות · טיימר' : 'טיימר'}</span>
            </button>
            {difficulty && (
              <div className="flex items-center gap-1">
                <span>📊</span>
                <span className="break-words">{difficulty}</span>
              </div>
            )}
            {Boolean(recipe.servings) && !recipe.ingredients.length && (
              <div className="flex items-center gap-1">
                <span>🍽️</span>
                <span className="break-words">{recipe.servings} מנות</span>
              </div>
            )}
          </div>

          <RecipeTimersPanel
            recipeId={recipe.id.toString()}
            recipeName={title}
            recipeUrl={`/recipe/${recipe.telegram_id}`}
            instructions={recipe.instructions}
            preparationTime={recipe.preparation_time}
            showForm={timerVisible}
          />
        </div>

        {recipe.categories.length > 0 && (
          <div className="mb-2">
            <CategoryTags categories={recipe.categories} />
          </div>
        )}

        {authState.user && recipe.id > 0 && recipe.telegram_id !== 0 && <OfflineRecipeControl recipe={recipe} />}

        {recipe.ingredients.length > 0 && (
          <div className="mt-4 pt-3 border-t border-secondary-100">
            <div className="flex flex-wrap justify-between items-center gap-2 mb-2">
              <h3 className="text-lg font-medium text-[#285b50]">מצרכים</h3>
              <ServingsMultiplier key={stepKey} servings={recipe.servings} value={multiplier} onChange={setMultiplier} />
            </div>
            <IngredientListView key={stepKey} storageKey={stepKey + ':ingredients'} ingredients={recipe.ingredients} multiplier={multiplier} />
          </div>
        )}

        {instructionLines.length > 0 && (
          <div className="mt-4">
            <CookingSteps recipe={recipe} multiplier={multiplier} key={stepKey} lines={instructionLines} step={activeStep} onStep={jump} />
            {multiplier !== 1 && <p className="text-sm text-secondary-600">הכמויות בהוראות ובליווי הקולי נשארות לפי המתכון המקורי.</p>}
            <RecipeVoiceGuide key={cookingRecipe.id + ':' + cookingRecipe.version} navigation={{ step: activeStep, onStep: jump }} steps={instructionLines} recipe={cookingRecipe} ingredients={recipe.ingredients.map(i => i.name)} />
          </div>
        )}
      </div>
    </div>
  );
};

export default RecipeDisplay;
