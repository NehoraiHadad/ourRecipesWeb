'use client';
import { useAuthContext } from '@/context/AuthContext';
import { createContext, useContext, useState, useEffect, ReactNode } from 'react';

interface FavoritesContextType {
  favorites: number[]; // telegram_ids
  hasLegacy: boolean;
  importFavorites: () => void;
  toggleFavorite: (telegramId: number) => void;
  isFavorite: (telegramId: number) => boolean;
  setFavorites: (favorites: number[] | ((prev: number[]) => number[])) => void;
}

const FavoritesContext = createContext<FavoritesContextType | undefined>(undefined);

const EMPTY_IDS: number[] = [];
const STORAGE_KEY = 'favorite-recipes';

export function FavoritesProvider({ children }: { children: ReactNode }) {
  const { authState } = useAuthContext();
  const key = authState.user ? `${STORAGE_KEY}:${authState.user.id}` : null;
  const [favorites, setFavorites] = useState<number[]>([]);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [legacy, setLegacy] = useState<number[]>([]);

  useEffect(() => {
    function load(name: string): number[] {
      try {
        const ids: unknown = JSON.parse(localStorage.getItem(name) ?? '[]');
        return Array.isArray(ids) ? ids.filter(Number.isSafeInteger) : [];
      } catch { return []; }
    }
    setFavorites(key ? load(key) : []);
    setLegacy(key ? load(STORAGE_KEY) : []);
    setLoadedKey(key);
  }, [key]);

  useEffect(() => {
    if (key && key === loadedKey) {
      try { localStorage.setItem(key, JSON.stringify(favorites)); } catch { /* session only */ }
    }
  }, [favorites, key, loadedKey]);

  const importFavorites = () => {
    if (!key || key !== loadedKey) return;
    const updated = Array.from(new Set([...favorites, ...legacy]));
    try {
      localStorage.setItem(key, JSON.stringify(updated));
      localStorage.removeItem(STORAGE_KEY);
      setLegacy([]);
      setFavorites(updated);
    } catch { /* Leave legacy data intact if storage is full. */ }
  };
  const toggleFavorite = (id: number) => setFavorites(prev =>
    prev.includes(id) ? prev.filter(value => value !== id) : [...prev, id]);

  const isFavorite = (telegramId: number): boolean => {
    return favorites.includes(telegramId);
  };

  return (
    <FavoritesContext.Provider value={{ 
      favorites: key === loadedKey ? favorites : EMPTY_IDS,
      hasLegacy: legacy.length > 0,
      importFavorites,
      toggleFavorite, 
      isFavorite,
      setFavorites 
    }}>
      {children}
    </FavoritesContext.Provider>
  );
}

export function useFavorites() {
  const context = useContext(FavoritesContext);
  if (context === undefined) {
    throw new Error('useFavorites must be used within a FavoritesProvider');
  }
  return context;
} 