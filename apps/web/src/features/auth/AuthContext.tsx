import * as React from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Navigate, useLocation } from 'react-router-dom';
import type { AuthUser } from '@founderreach/shared';
import { apiRequest, getAuthToken, setAuthToken } from '@/lib/api';
import { Skeleton } from '@/components/ui/Skeleton';

interface AuthContextValue {
  user: AuthUser | null;
  isLoading: boolean;
  setSession: (token: string, user: AuthUser) => void;
  refreshUser: () => Promise<void>;
  logout: () => void;
}

const AuthContext = React.createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = React.useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = React.useState<boolean>(() => Boolean(getAuthToken()));
  const activeUserIdRef = React.useRef<string | null>(null);

  const refreshUser = React.useCallback(async () => {
    const token = getAuthToken();
    if (!token) {
      activeUserIdRef.current = null;
      queryClient.clear();
      setUser(null);
      setIsLoading(false);
      return;
    }

    try {
      const data = await apiRequest<{ user: AuthUser }>('/auth/me');
      if (activeUserIdRef.current && activeUserIdRef.current !== data.user.id) {
        queryClient.clear();
      }
      activeUserIdRef.current = data.user.id;
      setUser(data.user);
    } catch {
      activeUserIdRef.current = null;
      setAuthToken(null);
      queryClient.clear();
      setUser(null);
    } finally {
      setIsLoading(false);
    }
  }, [queryClient]);

  React.useEffect(() => {
    void refreshUser();
  }, [refreshUser]);

  const setSession = React.useCallback(
    (token: string, nextUser: AuthUser) => {
      if (activeUserIdRef.current !== nextUser.id) {
        queryClient.clear();
      }
      activeUserIdRef.current = nextUser.id;
      setAuthToken(token);
      setUser(nextUser);
      setIsLoading(false);
    },
    [queryClient],
  );

  const logout = React.useCallback(() => {
    activeUserIdRef.current = null;
    setAuthToken(null);
    queryClient.clear();
    setUser(null);
  }, [queryClient]);

  return (
    <AuthContext.Provider value={{ user, isLoading, setSession, refreshUser, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = React.useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}

export function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-6">
        <div className="w-full max-w-md space-y-3">
          <Skeleton className="h-8 w-40" />
          <Skeleton className="h-32 w-full" />
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return <React.Fragment key={user.id}>{children}</React.Fragment>;
}

