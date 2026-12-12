import React, { useState, useEffect, useCallback, useRef } from 'react';
import Spinner from '@/components/ui/Spinner';
import { useNotification } from '@/context/NotificationContext'
import styles from './discovery.module.css';
import type { SerializedRecipe } from '@/lib/serializers/recipeTypes';
import { useDebounce } from '@/hooks/useDebounce';
import { hebrewSearch } from '@/lib/recipes/hebrewSearch';
import { SearchService } from '@/services/searchService';
import { CategoryService } from '@/services/categoryService';

interface SearchProps {
  onSearch: (newRecipes: Record<string, SerializedRecipe>) => void
  resultCount?: number | ""
  className?: string
  onClear?: () => void
  onFirstPage?: () => void
  browse?: number
  onCategories?: (categories: string[]) => void
  quickCategory?: string
}

export function Search({ onSearch, resultCount, className, onClear, onFirstPage, browse, quickCategory, onCategories }: SearchProps) {

  const { addNotification } = useNotification();
  const autoSearch = useRef(false);
  const request = useRef(0);
  const suggestionRequest = useRef(0);
  const [suggesting, setSuggesting] = useState(false);
  const [failed, setFailed] = useState(false);
  const [failedPage, setFailedPage] = useState(1);
  const [nextPage, setNextPage] = useState<number | null>(null);
  const previous = useRef<Record<string, SerializedRecipe>>({});
  const [query, setQuery] = useState('');
  const [literal, setLiteral] = useState(false);
  const interpretation = hebrewSearch(query);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [availableCategories, setAvailableCategories] = useState<string[]>([]);
  const [isLoadingCategories, setIsLoadingCategories] = useState(false);
  const [active, setActive] = useState(-1);
  const input = useRef<HTMLInputElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const [advancedFilters, setAdvancedFilters] = useState({
    preparationTime: '',
    difficulty: '',
    // Raw, comma-separated text exactly as typed. Splitting on every
    // keystroke would swallow the separator the user just pressed, so the
    // terms are derived with `splitTerms` where they are actually needed.
    includeTerms: '',
    excludeTerms: ''
  });
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);


  const debouncedQuery = useDebounce(query, 300);

  /** `"שוקולד, אגוזים"` -> `['שוקולד', 'אגוזים']`. */
  const splitTerms = (value: string): string[] =>
    value
      .split(',')
      .map((term) => term.trim())
      .filter(Boolean);

  const includeTerms = splitTerms(advancedFilters.includeTerms);
  const excludeTerms = splitTerms(advancedFilters.excludeTerms);

  const handleSearch = useCallback(async (searchQuery: string) => {
    const id = ++suggestionRequest.current;
    if (!searchQuery.trim()) {
      setSuggestions([]);
      setSuggesting(false);
      return;
    }
    setSuggesting(true);
    try {
      const data = await SearchService.getSearchSuggestions(searchQuery);
      if (id === suggestionRequest.current) setSuggestions(Array.isArray(data) ? data : data?.data ?? []);
    } catch {
      if (id === suggestionRequest.current) setSuggestions([]);
    } finally {
      if (id === suggestionRequest.current) setSuggesting(false);
    }
  }, []);

  useEffect(() => {
    if (showSuggestions && query === debouncedQuery) void handleSearch(debouncedQuery);
  }, [debouncedQuery, handleSearch, query, showSuggestions]);

  useEffect(() => {
    if (active >= 0) document.getElementById('suggestion-' + active)?.scrollIntoView?.({ block: 'nearest' });
  }, [active]);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    suggestionRequest.current++;
    setActive(-1);
    setSuggestions([]);
    setLiteral(false);
    setQuery(e.target.value);
    setShowSuggestions(true);
  };

  const handleSuggestionClick = (suggestion: string) => {
    // A chosen title, including words like "ללא", is always a literal query.
    setLiteral(true);
    setQuery(suggestion);
    setShowSuggestions(false);
    if (suggestion === query) void performSearch(query, 1, true);
    else autoSearch.current = true;
  };

  const performSearch = async (searchQuery: string, page = 1, exact = literal) => {
    const id = ++request.current;
    setFailed(false);
    setIsLoading(true);
    setShowSuggestions(false);
    setActive(-1);
    setShowAdvancedFilters(false);

    try {
      const parsed = exact ? null : hebrewSearch(searchQuery);
      const response = await SearchService.search({
        page, pageSize: 100,
        query: parsed?.query ?? searchQuery,
        categories: selectedCategories,
        preparationTime: Number(advancedFilters.preparationTime) || parsed?.preparationTime,
        difficulty: advancedFilters.difficulty || parsed?.difficulty,
        includeTerms: Array.from(new Set([...includeTerms, ...(parsed?.includeTerms ?? [])])),
        excludeTerms: Array.from(new Set([...excludeTerms, ...(parsed?.excludeTerms ?? [])]))
      });

      if (id !== request.current) return;
      previous.current = page === 1 ? response.results : { ...previous.current, ...response.results };
      setNextPage(response.hasMore ? page + 1 : null);
      if (page === 1) onFirstPage?.();
      onSearch(previous.current);
    } catch {
      if (id === request.current) { setFailedPage(page); setFailed(true); }
    } finally {
      if (id === request.current) setIsLoading(false);
    }
  };

  const searchRef = useRef(performSearch);
  useEffect(() => { searchRef.current = performSearch; });
  useEffect(() => {
    if (autoSearch.current) {
      autoSearch.current = false;
      void searchRef.current(query);
    } else {
      request.current++;
      setIsLoading(false);
      setNextPage(null);
      setFailed(false);
    }
  }, [query, selectedCategories, advancedFilters]);

  useEffect(() => {
    if (browse) {
      autoSearch.current = true;
      setQuery('');
      setLiteral(false);
      clearAllFilters();
      if (quickCategory) setSelectedCategories([quickCategory]);
    }
  }, [browse, quickCategory]);

  const fetchCategories = useCallback(async () => {
    setIsLoadingCategories(true);
    try {
      const response = await CategoryService.getCategories();
      setAvailableCategories(response.data);
      onCategories?.(response.data.slice(0, 4));
    } catch (error) {
      addNotification({
        message: 'שגיאה בטעינת קטגוריות',
        type: 'error',
        duration: 5000
      });
    } finally {
      setIsLoadingCategories(false);
    }
  }, [addNotification, onCategories]);

  useEffect(() => {
    void fetchCategories();
  }, [fetchCategories]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    // `performSearch` reads the selected categories and the advanced filters
    // straight off state and hands them all to `SearchService.search`.
    await performSearch(query);
  };

  const handleCategoryClick = (category: string) => {
    setSelectedCategories(prev => 
      prev.includes(category)
        ? prev.filter(c => c !== category)
        : [...prev, category]
    );
  };

  const clearAllFilters = () => {
    setSelectedCategories([]);
    setAdvancedFilters({
      preparationTime: '',
      difficulty: '',
      includeTerms: '',
      excludeTerms: ''
    });
  };

  const filterCount = selectedCategories.length + includeTerms.length + excludeTerms.length +
    Number(!!advancedFilters.preparationTime) + Number(!!advancedFilters.difficulty);
  const hasSearch = !!query || filterCount > 0 || (resultCount !== '' && resultCount !== undefined);
  const showList = showSuggestions && !!query.trim() && !showAdvancedFilters && suggestions.length > 0;

  const criteria = interpretation && [
    interpretation.query,
    ...interpretation.includeTerms.map(term => 'עם ' + term),
    ...interpretation.excludeTerms.map(term => 'בלי ' + term),
    interpretation.preparationTime && !advancedFilters.preparationTime && 'עד ' + interpretation.preparationTime + ' דק׳ הכנה',
    interpretation.difficulty && !advancedFilters.difficulty && 'קל להכנה'
  ].filter(Boolean).join(' · ');

  function dismiss() {
    setShowSuggestions(false);
    setShowAdvancedFilters(false);
    setActive(-1);
  }

  useEffect(() => {
    const outside = (event: PointerEvent) => {
      if (!form.current?.contains(event.target as Node)) dismiss();
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, []);

  return (
    <div className={[styles.search, 'fixed bottom-0 inset-x-0 z-30 px-3 pt-2.5 pb-[calc(.625rem+env(safe-area-inset-bottom))] ', className].join(' ')}>
      <form ref={form} role="search" onSubmit={handleSubmit} aria-busy={isLoading}
        onBlur={event => {
          if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) dismiss();
        }}
        onKeyDown={event => {
          if (event.key === 'Escape') {
            event.preventDefault();
            input.current?.focus();
            dismiss();
          }
        }}
        className="relative w-full max-w-3xl mx-auto"
      >
        {failed && !showList && !showAdvancedFilters && (
          <div role="alert" className="absolute bottom-full mb-3 rounded-xl bg-white border border-red-200 px-4 shadow-md text-secondary-900">
            לא הצלחנו לחפש כרגע. <button type="button" className="underline min-h-11 text-primary-900" onClick={() => performSearch(query, failedPage)}>ניסיון חוזר</button>
          </div>
        )}
        {!failed && nextPage && !!resultCount && !showList && !showAdvancedFilters && (
          <button type="button" className="absolute bottom-full mb-3 bg-primary-900 shadow-md rounded-xl text-white px-4 min-h-11"
            disabled={isLoading} onClick={() => performSearch(query, nextPage)}>עוד מתכונים</button>
        )}
        {criteria && !showList && !showAdvancedFilters && (
          <div className={styles.interpretation}>
            <div>
              <p className="max-h-16 overflow-auto break-words">{literal ? 'חיפוש המילים כפי שנכתבו' : criteria}</p>
              {!literal && !!interpretation?.excludeTerms.length && <small>סינון לפי טקסט בלבד. יש לבדוק אלרגנים במתכון.</small>}
            </div>
            <button type="button" onClick={() => {
              setLiteral(!literal);
              void performSearch(query, 1, !literal);
            }}>{literal ? 'חיפוש חכם' : 'חיפוש מילולי'}</button>
          </div>
        )}
        <div className="flex items-center gap-1">
          <div className="relative flex-1 flex items-center min-h-12 min-w-0 bg-white rounded-xl border border-[#e3e9e6] shadow-[0_3px_16px_#25483809] focus-within:ring-1 focus-within:ring-primary-900">
            <input ref={input} role="combobox" aria-autocomplete="list"
              aria-controls={showList ? 'recipe-suggestions' : undefined}
              aria-expanded={showList}
              aria-activedescendant={showList && active >= 0 ? 'suggestion-' + active : undefined}
              aria-label="חיפוש מתכונים לפי שם או מצרך" type="search" enterKeyHint="search" autoComplete="off"
              placeholder="חיפוש..." value={query} onChange={handleInputChange}
              onFocus={() => { setShowSuggestions(true); setShowAdvancedFilters(false); }}
              onKeyDown={event => {
                if (event.nativeEvent.isComposing) return;
                if (showList && ['ArrowDown', 'ArrowUp'].includes(event.key)) {
                  event.preventDefault();
                  const n = suggestions.length;
                  setActive(event.key === 'ArrowDown' ? (active + 1) % n : active <= 0 ? n - 1 : active - 1);
                } else if (event.key === 'Enter' && showList && active >= 0) {
                  event.preventDefault();
                  handleSuggestionClick(suggestions[active]);
                }
              }}
              className="flex-1 w-0 min-w-0 px-3 h-11 text-base bg-transparent outline-none placeholder:text-secondary-700"
            />
            {hasSearch && (
              <button type="button" aria-label="ניקוי החיפוש" className="w-11 h-11 text-xl" onClick={() => {
                setQuery('');
                setLiteral(false);
                clearAllFilters();
                input.current?.focus();
                dismiss();
                onClear?.();
              }}>×</button>
            )}
            <button type="button" aria-label="חיפוש מתקדם" aria-expanded={showAdvancedFilters}
              aria-controls="advanced-recipe-filters"
              onClick={() => { setShowSuggestions(false); setShowAdvancedFilters(open => !open); }}
              className="relative text-primary-900 hover:bg-primary-50 w-11 h-11 rounded-xl grid place-items-center"
            >
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6V4m0 2a2 2 0 100 4m0-4a2 2 0 110 4m-6 8a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4m6 6v10m6-2a2 2 0 100-4m0 4a2 2 0 110-4m0-4V4" />
              </svg>
              {!!filterCount && <span className="absolute top-0 left-0 bg-primary-900 text-white text-xs rounded-full min-w-4">{filterCount}</span>}
            </button>
            <button type="submit" aria-label="חפש" disabled={isLoading}
              className="m-1 h-11 w-12 flex items-center justify-center rounded-lg bg-primary-50 text-primary-900 hover:bg-primary-100 motion-safe:transition motion-safe:active:scale-95">
              {isLoading ? (
                <span role="status" className="h-5 w-5 border-2 border-current rounded-full border-b-transparent motion-safe:animate-spin"><span className="sr-only">מחפש…</span></span>
              ) : (
                <svg aria-hidden="true" className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
              )}
            </button>
          </div>
        </div>

        {showSuggestions && suggesting && <span className="sr-only" role="status">טוען הצעות</span>}
        {showList && (
          <ul role="listbox" id="recipe-suggestions" aria-label="הצעות חיפוש"
            className={styles.reveal + ' absolute bottom-full inset-x-0 mb-2 bg-white rounded-2xl shadow-lg border p-2 max-h-[min(40dvh,18rem)] overflow-y-auto'}>
            {suggestions.map((suggestion, index) => (
              <li role="option" id={'suggestion-' + index} key={index}
                aria-selected={index === active}
                onMouseDown={event => event.preventDefault()}
                onClick={() => handleSuggestionClick(suggestion)}
                className="cursor-pointer px-3 py-3 rounded-lg text-secondary-800 aria-selected:bg-primary-100 hover:bg-primary-50">
                {suggestion}
              </li>
            ))}
          </ul>
        )}

        <section id="advanced-recipe-filters" hidden={!showAdvancedFilters}
          className={styles.reveal + ' absolute bottom-full inset-x-0 mb-2 max-h-[min(60dvh,30rem)] overflow-y-auto overscroll-contain bg-white border rounded-2xl shadow-lg p-4'}>
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-secondary-900">חיפוש מתקדם</h2>
            <button type="button" onClick={clearAllFilters} className="underline text-sm text-primary-900 min-h-11">ניקוי מסננים</button>
          </div>
          <p className="text-sm text-secondary-700 mb-2">אפשר גם לכתוב בשורת החיפוש ״מרק עם עדשים בלי בצל עד חצי שעה״.</p>
          {isLoadingCategories ? <Spinner size="sm" message="טוען..." /> : (
            <div className="flex gap-2 overflow-x-auto pb-3" role="group" aria-label="קטגוריות">
              {availableCategories.map(category => (
                <button key={category} type="button" onClick={() => handleCategoryClick(category)}
                  aria-pressed={selectedCategories.includes(category)}
                  className="shrink-0 min-h-11 px-3 rounded-full text-sm text-secondary-800 border motion-safe:transition-colors aria-pressed:bg-primary-900 aria-pressed:text-white">
                  {category}
                </button>
              ))}
            </div>
          )}
          {showAdvancedFilters && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label
                    htmlFor="search-preparation-time"
                    className="text-sm font-medium text-secondary-700"
                  >
                    זמן הכנה:
                  </label>
                  <select
                    id="search-preparation-time"
                    value={advancedFilters.preparationTime}
                    onChange={(e) => setAdvancedFilters(prev => ({
                      ...prev,
                      preparationTime: e.target.value
                    }))}
                    className="w-full px-3 py-1.5 text-base min-h-11 border border-secondary-300 rounded-lg
                             bg-white focus:border-primary-300 focus:ring-2 focus:ring-primary-900"
                  >
                    <option value="">הכל</option>
                    <option value="15">עד 15 דקות</option>
                    <option value="30">עד 30 דקות</option>
                    <option value="60">עד שעה</option>
                    <option value="120">עד שעתיים</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="search-difficulty"
                    className="text-sm font-medium text-secondary-700"
                  >
                    רמת קושי:
                  </label>
                  <select
                    id="search-difficulty"
                    value={advancedFilters.difficulty}
                    onChange={(e) => setAdvancedFilters(prev => ({
                      ...prev,
                      difficulty: e.target.value
                    }))}
                    className="w-full px-3 py-1.5 text-base min-h-11 border border-secondary-300 rounded-lg
                             bg-white focus:border-primary-300 focus:ring-2 focus:ring-primary-900"
                  >
                    <option value="">הכל</option>
                    <option value="easy">קל</option>
                    <option value="medium">בינוני</option>
                    <option value="hard">מורכב</option>
                  </select>
                </div>
              </div>

              {/* Include/Exclude Terms */}
              <div className="space-y-3">
                <div className="col-span-2 space-y-1.5">
                  <label
                    htmlFor="search-include-terms"
                    className="text-sm font-medium text-secondary-700"
                  >
                    חייב להכיל:
                  </label>
                  <input
                    id="search-include-terms"
                    type="text"
                    placeholder="הפרידו בין מילים בפסיקים"
                    value={advancedFilters.includeTerms}
                    onChange={(e) => setAdvancedFilters(prev => ({
                      ...prev,
                      includeTerms: e.target.value
                    }))}
                    className="w-full px-3 py-1.5 text-base min-h-11 border border-secondary-300 rounded-lg
                             bg-white focus:border-primary-300 focus:ring-2 focus:ring-primary-900
                             outline-none transition-all duration-200"
                  />
                </div>

                <div className="col-span-2 space-y-1.5">
                  <label
                    htmlFor="search-exclude-terms"
                    className="text-sm font-medium text-secondary-700"
                  >
                    לא להכיל:
                  </label>
                  <input
                    id="search-exclude-terms"
                    type="text"
                    placeholder="הפרידו בין מילים בפסיקים"
                    value={advancedFilters.excludeTerms}
                    onChange={(e) => setAdvancedFilters(prev => ({
                      ...prev,
                      excludeTerms: e.target.value
                    }))}
                    className="w-full px-3 py-1.5 text-base min-h-11 border border-secondary-300 rounded-lg
                             bg-white focus:border-primary-300 focus:ring-2 focus:ring-primary-900
                             outline-none transition-all duration-200"
                  />
                </div>
              </div>
              <button type="submit" className="rounded-xl text-white bg-primary-900 w-full min-h-11">הצגת תוצאות</button>
            </div>
          )}
        </section>
      </form>
    </div>
  );
}

export default Search;
