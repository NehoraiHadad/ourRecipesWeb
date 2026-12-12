"use client"
import React, { createContext, useContext, useState, ReactNode, useEffect } from 'react';
import { activateOfflineAccount } from '@/services/offlineRecipes';
import { useShoppingSync } from '@/hooks/useShoppingSync';
import { authService } from '@/services/authService';
import type { User } from '@/types/auth';

interface AuthState {
  isAuthenticated: boolean;
  canEdit: boolean;
  isLoading: boolean;
  error: string | null;
  user: User | null;
}

export const AuthContext = createContext<{
  authState: AuthState
  setAuthState: React.Dispatch<React.SetStateAction<AuthState>>
}>({
  authState: {
    isAuthenticated: false,
    canEdit: false,
    isLoading: true,
    error: null,
    user: null
  },
  setAuthState: () => {}
})

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [authState, setAuthState] = useState<AuthState>({
    isAuthenticated: false,
    canEdit: false,
    isLoading: true,
    error: null,
    user: null
  });

  const account = authState.user ? String(authState.user.id) : null;
  useShoppingSync(account, authState.isLoading);
  useEffect(() => {
    // A connection failure is not a sign-out. Preserve explicitly saved copies.
    if (!authState.isLoading && !authState.error) activateOfflineAccount(account);
  }, [account, authState.isLoading, authState.error]);

  useEffect(() => {
    let current = true;
    async function checkAuth() {
      try {
        const response = await authService.validate();
      
        if (!current) return;
        setAuthState(prev => prev.isLoading ? ({
          isAuthenticated: response.authenticated,
          canEdit: response.canEdit,
          isLoading: false,
          error: null,
          user: response.user_id ? {
            id: response.user_id,
            name: response.name || '',
            type: (response.type as "guest" | "telegram") || null
          } : null
        }) : prev);
      } catch (error) {
        if (!current) return;
        const expired = (error as { status?: number })?.status === 401;
        setAuthState(prev => prev.isLoading ? ({
          isAuthenticated: false,
          canEdit: false,
          isLoading: false,
          error: expired ? null : 'Failed to verify authentication',
          user: null
        }) : prev);
      }
    }
    void checkAuth();
    return () => { current = false; };
  }, []);

  return (
    <AuthContext.Provider value={{ authState, setAuthState }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuthContext = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuthContext must be used within an AuthProvider');
  }
  return context;
};
