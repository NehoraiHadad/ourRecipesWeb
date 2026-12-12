"use client";
import { useState, useEffect, useRef } from "react";
import styles from '@/components/discovery.module.css';
import Image from "next/image";

import Spinner from "@/components/ui/Spinner";
import Recipes from "@/components/Recipes";
import Search from "@/components/Search";
import { useAuth } from "@/hooks/useAuth";
import Modal from "@/components/Modal";

import MealSuggestionForm from "@/components/MealSuggestionForm";
import { RecipeCardSkeleton } from '@/components/ui/Skeleton'
import { Typography } from "@/components/ui/Typography";
import { Container } from "@/components/ui/Container";
import { RecentlyViewedRecipes } from '@/components/RecentlyViewedRecipes';
import { useFavorites } from '@/contexts/FavoritesContext';
import { useSearchContext } from '@/contexts/SearchContext';
import RecipeDetails from "@/components/recipe/RecipeDetails";
import { RecipeService } from "@/services/recipeService";
import type { SerializedRecipe } from "@/lib/serializers/recipeTypes";

export default function Page() {
  const [categories, setCategories] = useState<string[]>([]);
  const [quickCategory, setQuickCategory] = useState('');
  const [browse, setBrowse] = useState(0);
  const [mealSuggestionForm, setMealSuggestionForm] = useState(false);
  const [favoriteRecipes, setFavoriteRecipes] = useState<SerializedRecipe[]>([]);
  const [isLoadingFavorites, setIsLoadingFavorites] = useState(true);
  const [favoritesError, setFavoritesError] = useState<string | null>(null);
  const { isAuthenticated, isLoading } = useAuth("/login", false);
  const { favorites, hasLegacy, importFavorites } = useFavorites();
  const { searchResults, resultCount, setSearchResults, setResultCount, clearSearch } = useSearchContext();
  
  // Recipe Modal State
  const [selectedRecipe, setSelectedRecipe] = useState<SerializedRecipe | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [isLoadingRecipe, setIsLoadingRecipe] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const recipeRequest = useRef(0);
  const lastRecipe = useRef<number | null>(null);
  const scrollArea = useRef<HTMLDivElement>(null);
  const [retryFavorites, setRetryFavorites] = useState(0);
  const handleRecipeClick = async (telegramId: number) => {
    const request = ++recipeRequest.current;
    lastRecipe.current = telegramId;
    setIsLoadingRecipe(true);
    setError(null);
    try {
      // Always read the recipe itself (`GET /api/recipes/:telegram_id`): the
      // search/favourite rows are list projections, and a modal that opens on
      // stale content would save over newer text.
      const recipe = await RecipeService.fetchRecipe(telegramId);
      if (recipeRequest.current === request) setSelectedRecipe(recipe);
    } catch (error) {
      if (recipeRequest.current === request) setError(error instanceof Error ? error.message : 'לא ניתן למצוא את המתכון');
    } finally {
      if (recipeRequest.current === request) setIsLoadingRecipe(false);
    }
  };

  useEffect(() => {
    let current = true;
    setFavoritesError(null);
    setIsLoadingFavorites(true);
    RecipeService.fetchFavorites(favorites).then(rows => {
      if (current) setFavoriteRecipes(rows);
    }).catch(() => {
      if (current) setFavoritesError('לא הצלחנו לטעון את המועדפים');
    }).finally(() => {
      if (current) setIsLoadingFavorites(false);
    });
    return () => { current = false; };
  }, [favorites, retryFavorites]);

  if (isLoading) {
    return (
      <div className="h-full flex items-center justify-center">
        <Spinner message="מאמת..." />
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="h-full flex items-center justify-center">
        <Spinner message="חוזר לדף הכניסה..." />
      </div>
    );
  }

  const handleSearch = (newRecipes: Record<string, SerializedRecipe>) => {
    setSearchResults(newRecipes);
    setResultCount(Object.keys(newRecipes).length);
  };

  const daily = favoriteRecipes.length > 1
    ? favoriteRecipes[Math.floor(Date.now() / 86400000) % favoriteRecipes.length] : undefined;

  return (
    <div className="h-full bg-[#fcfbf8] flex flex-col overflow-hidden">
      <Container className="h-full flex flex-col overflow-hidden py-4 sm:py-6 px-4 sm:px-6">
        {/* Content Area */}
        <div className="flex-1 flex flex-col min-h-0">
          <div ref={scrollArea} className="overflow-y-auto flex-1 min-h-0 -mx-4 px-4 pb-24">
            {resultCount === '' && (
              <section className={styles.welcome + ' ' + styles.reveal}>
                <div>
                  <h1>מה מבשלים <span>היום?
                    <svg aria-hidden="true" viewBox="0 0 106 10" fill="none">
                      <path pathLength="1" d="M103 5Q64 -1 3 7Q38 4 69 7" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </span></h1>
                  <p>ספר המתכונים המשפחתי</p>
                </div>
                <div className={styles.skillet} aria-hidden="true">
                  <Image src="/shakshuka.png" width={1330} height={1182} sizes="(max-width: 640px) 41vw, 228px"
                    alt="" priority />
                  <svg viewBox="0 0 54 46" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round">
                    <path d="M11 42C22 33 1 25 13 14" />
                    <path d="M26 39C40 28 15 19 30 4" />
                    <path d="M41 42C51 33 34 27 44 17" />
                  </svg>
                </div>
              </section>
            )}
            {resultCount === 0 && (
              <div role="status" className="text-center py-6">
                <h1 className="text-xl font-semibold text-secondary-900">לא מצאנו מתכונים מתאימים</h1>
                <p className="mt-2 text-secondary-700">נסו מצרך אחר או הסירו מסננים.</p>
              </div>
            )}
            {resultCount !== '' && resultCount > 0 && <h1 className="sr-only">תוצאות חיפוש</h1>}
            {!resultCount && <div className={styles.actions}>
              <button onClick={() => { setQuickCategory(''); setBrowse(x => x + 1); }}>
                <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
                  <path d="M12 6Q7 3 2 5V19Q7 17 12 20Q17 17 22 19V5Q17 3 12 6V20"/>
                </svg>
                כל המתכונים
              </button>
              <button onClick={() => setMealSuggestionForm(true)}>
                <svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinejoin="round">
                  <path d="M10 4Q11 12 19 13Q11 14 10 22Q9 14 1 13Q9 12 10 4ZM19 1Q19 5 23 5Q19 5 19 9Q19 5 15 5Q19 5 19 1Z"/>
                </svg>
                הצעה עם AI
              </button>
            </div>}
            {resultCount === '' && <div className="max-w-3xl mx-auto">
              {!!categories.length && <div className={styles.topics}>
                <h2>חיפוש מהיר</h2>
                {categories.map(category => <button key={category}
                  onClick={() => { setQuickCategory(category); setBrowse(x => x + 1); }}>{category}</button>)}
              </div>}
              {daily && <button aria-haspopup="dialog" className={styles.daily}
                onClick={() => handleRecipeClick(daily.telegram_id)}>
                  <span>מהמועדפים להיום</span>
                  <strong>{daily.title || 'מתכון ללא שם'}</strong>
                </button>}
            </div>}
            {resultCount === '' && <div className="mx-auto max-w-3xl">
              <RecentlyViewedRecipes onRecipeClick={handleRecipeClick} />
              {hasLegacy && <button onClick={importFavorites} className="underline text-primary-900 py-3">
                ייבוא המועדפים הישנים מהמכשיר לחשבון הנוכחי
              </button>}
              <section className={styles.saved}>
                <h2 className="flex items-center gap-2">
                  <Image src="/logo-heart.png" alt="" width={24} height={21} />
                  מתכונים מועדפים
                </h2>
                {isLoadingFavorites ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {[1, 2].map(n => <RecipeCardSkeleton key={n} />)}
                  </div>
                ) : favoritesError ? (
                  <div role="alert" className="text-center py-4 text-rose-800">
                    {favoritesError}
                    <button onClick={() => setRetryFavorites(n => n + 1)}
                      className="min-h-11 px-3 underline text-primary-900">ניסיון חוזר</button>
                  </div>
                ) : favoriteRecipes.length > 0 ? (
                  <Recipes recipes={favoriteRecipes} onRecipeClick={handleRecipeClick} />
                ) : (
                  <div className={styles.empty}>
                    <svg aria-hidden="true" viewBox="0 0 62 50" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                      <path pathLength="1" d="M30 44C24 36 1 26 5 12C9 -1 26 5 29 17C34 0 53 1 54 15C56 26 42 32 30 44L26 47"/>
                    </svg>
                    <p>יש מתכון שתמיד חוזרים אליו?</p>
                    <span>לחצו על הלב ליד המתכון והוא יישמר כאן בדפדפן.</span>
                  </div>
                )}
              </section>
            </div>}
            {resultCount !== '' && resultCount > 0 && (
              <Recipes recipes={Object.values(searchResults).sort((a, b) =>
                b.created_at.localeCompare(a.created_at) || b.id - a.id)} onRecipeClick={handleRecipeClick} />
            )}
          </div>
        </div>

        {/* Search Component - Fixed at bottom */}
        <div className="flex-shrink-0 sticky bottom-0 pt-4 -mx-4 px-4 sm:-mx-6 sm:px-6">
          <Search 
            onClear={() => { clearSearch(); if (scrollArea.current) scrollArea.current.scrollTop = 0; }}
            onFirstPage={() => { if (scrollArea.current) scrollArea.current.scrollTop = 0; }}
            onCategories={setCategories}
            quickCategory={quickCategory}
            browse={browse}
            onSearch={handleSearch}
            resultCount={resultCount}
            className="bg-gradient-to-t from-[#fcfbf8] via-[#fcfbf8] to-transparent"
          />
        </div>
      </Container>

      {/* Floating Action Button & Modals */}

      
      {/* Meal Suggestion Modal */}
      <Modal
        isOpen={mealSuggestionForm}
        onClose={() => setMealSuggestionForm(false)}
      >
        <MealSuggestionForm />
      </Modal>

      {/* Recipe Modal */}
      <Modal
        isOpen={!!selectedRecipe || isLoadingRecipe || !!error}
        onClose={() => {
          recipeRequest.current++;
          setIsLoadingRecipe(false);
          setSelectedRecipe(null);
          setIsEditing(false);
          setError(null);
        }}
        title={isEditing ? 'עריכת מתכון' : 'מתכון'}
      >
        {isLoadingRecipe && (
          <div role="status" className={styles.opening}>
            <svg aria-hidden="true" viewBox="0 0 56 48" width="56" height="48" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round">
              <path pathLength="1" d="M28 14Q18 7 5 12L4 39Q18 34 28 40Q39 33 51 38L50 11Q38 7 28 14V40"/>
              <path pathLength="1" d="M12 19L21 20M12 26L20 27M35 20L44 19M35 27L44 26"/>
            </svg>
            פותחים את המתכון…
          </div>
        )}
        
        {error && (
          <div role="alert" className="p-8 text-center">
            <Typography variant="body" className="text-red-600">
              {error}
            </Typography>
            <button className="text-primary-900 min-h-11 underline"
              onClick={() => { if (lastRecipe.current !== null) void handleRecipeClick(lastRecipe.current); }}>ניסיון חוזר</button>
          </div>
        )}
        
        {selectedRecipe && !isLoadingRecipe && !error && (
          <div className={styles.opened}>
            <RecipeDetails
              recipe={selectedRecipe}
              isEditing={isEditing}
              onEditStart={() => setIsEditing(true)}
              onEditEnd={() => setIsEditing(false)}
            />
          </div>
        )}
      </Modal>
    </div>
  );
} 