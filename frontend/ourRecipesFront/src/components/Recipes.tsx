import { useState, useEffect } from "react";
import type { SerializedRecipe } from "@/lib/serializers/recipeTypes";
import { RecipeCard } from './recipe/RecipeCard';
import styles from './discovery.module.css';
import { ViewModeToggle } from '@/components/ui/ViewModeToggle';
import { useInfiniteScroll } from '@/hooks/useInfiniteScroll';

type ViewMode = 'grid' | 'list';

interface RecipesProps {
  recipes: SerializedRecipe[];
  defaultView?: ViewMode;
  /** Called with the recipe's `telegram_id` — the key every recipe endpoint uses. */
  onRecipeClick?: (telegramId: number) => void;
}

const VIEW_MODE_KEY = 'recipeViewMode';

export default function Recipes({ recipes, defaultView = 'grid', onRecipeClick }: RecipesProps) {
  // Initialize with saved preference or default
  const [viewMode, setViewMode] = useState<ViewMode>(() => {
    try {
      const savedMode = localStorage.getItem(VIEW_MODE_KEY);
      return (savedMode === 'grid' || savedMode === 'list') ? savedMode : defaultView;
    } catch { return defaultView; }
  });

  const { displayedItems, hasMore, observerTarget, loadMore, displayedCount, totalItems } = useInfiniteScroll({
    items: recipes, itemsPerPage: 20
  });

  useEffect(() => {
    try { localStorage.setItem(VIEW_MODE_KEY, viewMode); } catch { /* Session only. */ }
  }, [viewMode]);

  return (
    <div>
      <div className="flex items-center justify-between gap-2 mb-2">
        <p role="status" className="font-medium text-secondary-800">
          {hasMore && displayedCount + ' מתוך '}
          {totalItems === 1 ? 'מתכון אחד' : totalItems + ' מתכונים'}
        </p>
        <ViewModeToggle viewMode={viewMode} onViewModeChange={setViewMode} />
      </div>
      <div key={viewMode} className={styles.collection + ' grid ' +
        (viewMode === 'grid' ? 'gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4' : 'grid-cols-1')}>
        {displayedItems.map(recipe => (
          <RecipeCard key={recipe.id} recipe={recipe} list={viewMode === 'list'}
            onClick={() => onRecipeClick?.(recipe.telegram_id)} />
        ))}
      </div>
      {hasMore && (
        <div ref={observerTarget} className="flex justify-center pt-4">
          <button type="button" className="min-h-11 px-4 underline text-primary-900" onClick={loadMore}>
            הצגת מתכונים נוספים
          </button>
        </div>
      )}
    </div>
  );
}
