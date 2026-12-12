import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuthContext } from '../context/AuthContext';
import { authService } from '../services/authService';

export function useAuth(redirectTo = '', redirectIfFound = false) {
  const { authState, setAuthState } = useAuthContext();
  const router = useRouter();
  const { isAuthenticated, isLoading } = authState;

  useEffect(() => {
    if (!isLoading && redirectTo && isAuthenticated === redirectIfFound) {
      router.replace(redirectTo);
    }
  }, [redirectIfFound, redirectTo, isAuthenticated, isLoading, router]);

  const logout = async () => {
    await authService.logout();
    setAuthState({ isAuthenticated: false, canEdit: false, isLoading: false, error: null, user: null });
    router.replace('/login');
  };

  return { ...authState, logout };
}
