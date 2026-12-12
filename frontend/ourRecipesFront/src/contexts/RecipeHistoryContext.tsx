'use client'
import { useAuthContext } from '@/context/AuthContext';
import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';

interface ViewedRecipe {
  id: number; // telegram_id
  title: string;
  lastViewedAt: string;
}

interface RecipeHistoryContextType {
  recentlyViewed: ViewedRecipe[];
  addToRecentlyViewed: (recipe: { id: number; title: string }) => void; // id = telegram_id
  removeFromHistory: (telegramId: number) => void;
  clearHistory: () => void;
}

const MAX_RECENT_RECIPES = 10;
const STORAGE_KEY = 'recently-viewed-recipes';

const RecipeHistoryContext = createContext<RecipeHistoryContextType | undefined>(undefined);

export function RecipeHistoryProvider({ children }: { children: React.ReactNode }) {
  const [recentlyViewed, setRecentlyViewed] = useState<ViewedRecipe[]>([]);

  const { authState } = useAuthContext();
  const key = authState.user ? `${STORAGE_KEY}:${authState.user.id}` : null;
  useEffect(() => {
    try {
      const saved = key ? JSON.parse(localStorage.getItem(key) ?? '[]') : [];
      setRecentlyViewed(Array.isArray(saved) ? saved : []);
    } catch { setRecentlyViewed([]); }
  }, [key]);

  // Add a recipe to recently viewed
  const addToRecentlyViewed = useCallback((recipe: { id: number; title: string }) => {
    if (!key) return;
    setRecentlyViewed(prev => {
      // Check if the recipe is already at the top of the list
      if (prev[0]?.id === recipe.id) {
        return prev;
      }
      
      // Remove the recipe if it already exists
      const filtered = prev.filter(r => r.id !== recipe.id);
      
      // Add the new recipe at the start
      const newRecent: ViewedRecipe = {
        id: recipe.id,
        title: recipe.title,
        lastViewedAt: new Date().toISOString()
      };
      
      // Keep only the last MAX_RECENT_RECIPES
      const updated = [newRecent, ...filtered].slice(0, MAX_RECENT_RECIPES);
      
      // Save to localStorage
      try { localStorage.setItem(key, JSON.stringify(updated)); } catch { /* session only */ }
      
      return updated;
    });
  }, [key]);

  // Remove a recipe from history
  const removeFromHistory = useCallback((telegramId: number) => {
    if (!key) return;
    setRecentlyViewed(prev => {
      const updated = prev.filter(r => r.id !== telegramId);
      try { localStorage.setItem(key, JSON.stringify(updated)); } catch { /* session only */ }
      return updated;
    });
  }, [key]);

  // Clear entire history
  const clearHistory = useCallback(() => {
    setRecentlyViewed([]);
    try { if (key) localStorage.removeItem(key); } catch { /* Session only. */ }
  }, [key]);

  return (
    <RecipeHistoryContext.Provider
      value={{
        recentlyViewed,
        addToRecentlyViewed,
        removeFromHistory,
        clearHistory,
      }}
    >
      {children}
    </RecipeHistoryContext.Provider>
  );
}

export function useRecipeHistory() {
  const context = useContext(RecipeHistoryContext);
  if (context === undefined) {
    throw new Error('useRecipeHistory must be used within a RecipeHistoryProvider');
  }
  return context;
} 