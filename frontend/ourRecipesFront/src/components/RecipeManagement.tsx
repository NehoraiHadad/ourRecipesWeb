import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { ViewMode, BulkAction } from '../types/management';
import RecipeToolbar from './RecipeToolbar';
import RecipeList from './management/RecipeList';
import RecipeImport from './management/RecipeImport';
import RecipeGrid from './management/RecipeGrid';
import Spinner from '@/components/ui/Spinner';
import { useAuthContext } from '../context/AuthContext';
import { useInfiniteScroll } from '@/hooks/useInfiniteScroll';
import { apiService } from '@/services/apiService';
import { RecipeService } from '@/services/recipeService';
import type { SerializedRecipe } from '@/lib/serializers/recipeTypes';
import ConfirmDialog from '@/components/ui/ConfirmDialog';

/** `GET /api/recipes/manage` is paginated; the management screen wants them all. */
const MANAGE_PAGE_SIZE = 100;

/** Bulk AI parsing runs per recipe — it needs a generous timeout. */
const BULK_TIMEOUT = 600000;

export default function RecipeManagement() {
  const [recipes, setRecipes] = useState<SerializedRecipe[]>([]);
  const [selectedRecipes, setSelectedRecipes] = useState<number[]>([]);
  const [viewMode, setViewMode] = useState<ViewMode>('list');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [deleteError, setDeleteError] = useState('');
  const [query, setQuery] = useState('');
  const [toolbarKey, setToolbarKey] = useState(0);
  const generation = useRef(0);
  const [isProcessing, setIsProcessing] = useState(false);
  const [sortBy, setSortBy] = useState('date_desc');
  const [filterBy, setFilterBy] = useState('all');
  const [recipeToDelete, setRecipeToDelete] = useState<SerializedRecipe | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const { authState } = useAuthContext();
  
  const fetchRecipes = useCallback(async () => {
    const id = ++generation.current;
    setError(null);
    try {
      setLoading(true);

      // `GET /api/recipes/manage` answers `{ data, pagination }` — walk the pages.
      const collected: SerializedRecipe[] = [];
      let page = 1;
      let totalPages = 1;

      do {
        const response = await apiService.get<{
          data: SerializedRecipe[];
          pagination: { page: number; totalPages: number };
        }>(`/api/recipes/manage?page=${page}&pageSize=${MANAGE_PAGE_SIZE}`, { timeout: 30000 });

        if (id !== generation.current) return;
        if (!Array.isArray(response?.data)) throw new Error('Invalid recipes response');
        collected.push(...response.data);
        totalPages = response?.pagination?.totalPages ?? 1;
        page += 1;
      } while (page <= totalPages);

      setRecipes(Array.from(new Map(collected.map(row => [row.id, row])).values()));
    } catch {
      if (generation.current === id) setError('טעינת המתכונים נכשלה. בדקו את החיבור ונסו שוב.');
    } finally {
      if (generation.current === id) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchRecipes();
  }, [fetchRecipes]);

  const handleBulkAction = async (action: BulkAction, data?: any) => {
    if (!selectedRecipes.length || !authState.canEdit || isProcessing || loading || error) return;
    
    setIsProcessing(true);
    try {
      // `POST /api/recipes/bulk` answers flat `{ processed, failed, total, remaining }`.
      const result = await apiService.post<{
        processed: number;
        failed: number;
        total: number;
        remaining: number;
      }>('/api/recipes/bulk', {
        action,
        recipeIds: selectedRecipes,
        data
      }, { timeout: BULK_TIMEOUT });

      // The server gives counts, not IDs. Replaying the whole selection
      // could process already completed recipes twice.
      const notes = [`עודכנו ${result.processed} מתוך ${result.total} מתכונים.`];
      if (result.failed) notes.push(`העיבוד נכשל עבור ${result.failed} מתכונים.`);
      if (result.remaining) notes.push(`נותרו ${result.remaining} לעיבוד. בדקו את הרשימה ובחרו את המתכונים שנותרו.`);
      setNotice(notes.join(' '));
      setSelectedRecipes([]);
      await fetchRecipes();
    } catch {
      setNotice('לא ניתן לאשר את השלמת העיבוד. בדקו אילו מתכונים עודכנו לפני ניסיון נוסף.');
      setSelectedRecipes([]);
      await fetchRecipes();
    } finally {
      setIsProcessing(false);
    }
  };

  const handleRecipeUpdate = async (updatedRecipe: SerializedRecipe) => {
    setRecipes(prev => prev.map(recipe => recipe.id === updatedRecipe.id ? updatedRecipe : recipe));
    setSelectedRecipes(prev => prev.filter(id => id !== updatedRecipe.id));
  };

  const handleViewModeChange = (mode: ViewMode) => {
      setViewMode(mode);
  };

  const handleConfirmDelete = async () => {
    if (!recipeToDelete || isDeleting || !authState.canEdit) return;
    setDeleteError('');

    setIsDeleting(true);
    try {
      await RecipeService.deleteRecipe(recipeToDelete.telegram_id);
      setRecipes(prev => prev.filter(r => r.id !== recipeToDelete.id));
      setSelectedRecipes(prev => prev.filter(id => id !== recipeToDelete.id));
      setNotice('המתכון נמחק בהצלחה');
      setRecipeToDelete(null);
    } catch {
      setDeleteError('לא הצלחנו למחוק את המתכון. נסו שוב.');
    } finally {
      setIsDeleting(false);
    }
  };

  const filteredAndSortedRecipes = useMemo(() => {
    const term = query.trim().toLocaleLowerCase('he');
    let result = term ? recipes.filter(recipe =>
      [recipe.title, ...(recipe.categories ?? []), recipe.raw_content].some(value => value?.toLocaleLowerCase('he').includes(term))
    ) : [...recipes];

    // Filter
    switch (filterBy) {
      case 'review':
        result = result.filter(recipe => recipe.needs_review);
        break;
      case 'parsed':
        result = result.filter(recipe => recipe.is_parsed);
        break;
      case 'not_parsed':
        result = result.filter(recipe => !recipe.is_parsed);
        break;
      case 'with_errors':
        result = result.filter(recipe => recipe.parse_errors && recipe.parse_errors.length > 0);
        break;
      case 'no_errors':
        result = result.filter(recipe => !recipe.parse_errors || recipe.parse_errors.length === 0);
        break;
      default:
        break;
    }

    // Sort
    switch (sortBy) {
      case 'date_desc':
        result.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
        break;
      case 'date_asc':
        result.sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
        break;
      case 'title_asc':
        result.sort((a, b) => (a.title ?? '').localeCompare(b.title ?? '', 'he'));
        break;
      case 'title_desc':
        result.sort((a, b) => (b.title ?? '').localeCompare(a.title ?? '', 'he'));
        break;
      case 'status':
        result.sort((a, b) => {
          if (a.is_parsed === b.is_parsed) return 0;
          return a.is_parsed ? -1 : 1;
        });
        break;
      default:
        break;
    }

    return result;
  }, [recipes, sortBy, filterBy, query]);

  // Infinite scroll for better performance
  const {
    displayedItems,
    hasMore,
    isLoading: isLoadingMore,
    observerTarget,
    loadMore,
    reset,
    displayedCount,
    totalItems
  } = useInfiniteScroll({
    items: filteredAndSortedRecipes,
    itemsPerPage: 20,
    initialPage: 1,
    threshold: 0.1
  });

  const handleSort = async (newSortBy: string) => {
    reset();
    setSortBy(newSortBy);
  };

  const handleFilter = async (newFilterBy: string) => {
    reset();
    setSelectedRecipes([]);
    setFilterBy(newFilterBy);
  };

  const commonProps = {
    recipes: displayedItems,
    selectedIds: selectedRecipes,
    onSelect: (id: number) => setSelectedRecipes(prev =>
      prev.includes(id) ? prev.filter(p => p !== id) : [...prev, id]
    ),
    onRecipeUpdate: handleRecipeUpdate,
    onDelete: (recipe: SerializedRecipe) => { setDeleteError(''); setRecipeToDelete(recipe); },
    onLoadMore: loadMore,
    hasMore,
    isLoadingMore,
    observerTarget
  };

  return (
    <div className="flex flex-col h-full min-w-0">
      <div className="[&_div:has(>select)]:min-w-0 [&_select]:!min-w-0 [&_select]:w-full sm:[&_select]:w-auto [&_select]:!px-1 sm:[&_select]:!px-3 [&_select]:min-h-11 sm:[&_select]:!min-w-[120px]">
        <RecipeToolbar key={toolbarKey}
          reviewCount={recipes.filter(recipe => recipe.needs_review).length}
          hasRows={totalItems > 0}
          selectedCount={selectedRecipes.length}
          onBulkAction={handleBulkAction}
          viewMode={viewMode}
          onViewModeChange={handleViewModeChange}
          isProcessing={isProcessing}
          onSort={handleSort}
          onFilter={handleFilter}
        />
      </div>
      {!loading && !error && (
        <div className="flex flex-wrap gap-2 items-center bg-white border-b p-2">
          {authState.canEdit && <RecipeImport disabled={isProcessing} onSaved={recipe => {
            setRecipes(prev => [recipe, ...prev]);
            setSelectedRecipes([]);
            setQuery('');
            setFilterBy('all');
            setSortBy('date_desc');
            setToolbarKey(key => key + 1);
            reset();
            setNotice('המתכון נוסף לספר המתכונים');
          }} />}
          {!!recipes.length && <input type="search" aria-label="חיפוש בניהול המתכונים" placeholder="חיפוש לפי שם, קטגוריה או מצרך"
            className="flex-1 min-w-0 min-h-11 px-3 text-sm rounded-lg border border-secondary-300"
            value={query} disabled={isProcessing} onChange={event => {
              setQuery(event.target.value);
              setSelectedRecipes([]);
              reset();
            }} />}
          <span role="status" className="text-sm text-secondary-700">{displayedCount} מתוך {totalItems}</span>
          {!!selectedRecipes.length && !isProcessing && (
            <button className="text-sm text-primary-900 min-h-11 px-2 underline" onClick={() => setSelectedRecipes([])}>ניקוי בחירה</button>
          )}
        </div>
      )}
      {notice && <div role="status" className="flex items-center justify-between gap-2 bg-primary-50 px-3 py-2 text-sm text-primary-900">
        <span>{notice}</span>
        <button type="button" className="min-h-11 px-2 underline" onClick={() => setNotice('')}>סגירה</button>
      </div>}

      {loading ? (
        <div className="flex-1 flex items-center justify-center"><Spinner message="טוענים מתכונים…" /></div>
      ) : error ? (
        <div className="m-auto px-4 py-6 text-center">
          <p role="alert" className="text-red-800">{error}</p>
          <button type="button" onClick={() => void fetchRecipes()} className="mt-3 rounded-lg px-4 min-h-11 bg-primary-900 text-white">ניסיון נוסף</button>
        </div>
      ) : displayedItems.length === 0 ? (
        <div className="m-auto p-4 text-center text-secondary-800">
          <p className="text-lg font-medium">{!recipes.length ? 'עדיין אין מתכונים לניהול' :
            filterBy === 'review' && !query.trim() ? 'אין מתכונים שממתינים לבדיקה' : 'אין מתכונים שמתאימים לבחירה'}</p>
          {!!recipes.length && <button type="button" className="mt-3 min-h-11 rounded-lg px-4 bg-primary-900 text-white"
            onClick={() => {
              setQuery('');
              setFilterBy('all');
              setSortBy('date_desc');
              setToolbarKey(key => key + 1);
              reset();
            }}>הצגת כל המתכונים</button>}
        </div>
      ) : (
        <fieldset disabled={isProcessing} aria-busy={isProcessing} key={filterBy + ':' + sortBy + ':' + query}
          className="min-h-0 min-w-0 flex-1 overflow-auto">
          {viewMode === 'list' ? <RecipeList {...commonProps} /> : <RecipeGrid {...commonProps} />}
        </fieldset>
      )}

      <ConfirmDialog
        isOpen={!!recipeToDelete}
        title="מחיקת מתכון"
        message={<>
          למחוק את ״{recipeToDelete?.title || 'מתכון ללא שם'}״?
          {deleteError && <span role="alert" className="mt-2 block text-red-800">{deleteError}</span>}
        </>}
        isLoading={isDeleting}
        onConfirm={handleConfirmDelete}
        onClose={() => setRecipeToDelete(null)}
      />
    </div>
  );
}