import { useState, useEffect, useRef, useCallback } from 'react';

export interface UseInfiniteScrollOptions<T> {
  items: T[];
  itemsPerPage?: number;
  initialPage?: number;
  threshold?: number; // Intersection observer threshold (0-1)
}

export function useInfiniteScroll<T>({
  items,
  itemsPerPage = 20,
  initialPage = 1,
  threshold = 0.1
}: UseInfiniteScrollOptions<T>) {
  const [currentPage, setCurrentPage] = useState(initialPage);
  const displayedItems = items.slice(0, currentPage * itemsPerPage);
  const hasMore = displayedItems.length < items.length;
  const observerTarget = useRef<HTMLDivElement>(null);
  const totalPages = Math.ceil(items.length / itemsPerPage);
  const loadMore = useCallback(() => {
    if (hasMore) setCurrentPage(page => Math.min(page + 1, totalPages));
  }, [hasMore, totalPages]);

  // Intersection Observer setup
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined' || !hasMore) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && hasMore) {
          loadMore();
        }
      },
      { threshold, rootMargin: '100px' } // Start loading 100px before reaching the bottom
    );

    const currentTarget = observerTarget.current;
    if (currentTarget) {
      observer.observe(currentTarget);
    }

    return () => {
      if (currentTarget) {
        observer.unobserve(currentTarget);
      }
    };
  }, [loadMore, hasMore, currentPage, threshold]);

  const reset = useCallback(() => setCurrentPage(initialPage), [initialPage]);
  useEffect(reset, [reset, itemsPerPage]);

  return {
    displayedItems,
    hasMore,
    isLoading: false,
    observerTarget,
    currentPage,
    totalPages,
    loadMore,
    reset,
    totalItems: items.length,
    displayedCount: displayedItems.length
  };
}
