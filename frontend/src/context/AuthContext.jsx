import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import apiClient, { TOKEN_KEY } from '../api/client';

const USER_KEY = 'gmbk_user';
const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_KEY));
  const [user, setUser] = useState(() => {
    try {
      const raw = localStorage.getItem(USER_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState(Boolean(localStorage.getItem(TOKEN_KEY)));

  const logout = useCallback(async () => {
    try {
      if (localStorage.getItem(TOKEN_KEY)) {
        await apiClient.post('/auth/logout').catch(() => {});
      }
    } finally {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(USER_KEY);
      setToken(null);
      setUser(null);
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    const storedToken = localStorage.getItem(TOKEN_KEY);
    if (!storedToken) {
      setLoading(false);
      return;
    }
    try {
      const res = await apiClient.get('/auth/me');
      const profile = res.data?.data?.user || null;
      if (profile) {
        setUser(profile);
        localStorage.setItem(USER_KEY, JSON.stringify(profile));
      }
    } catch {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(USER_KEY);
      setToken(null);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshProfile();
    const onUnauthorized = () => {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(USER_KEY);
      setToken(null);
      setUser(null);
    };
    window.addEventListener('gmbk:unauthorized', onUnauthorized);
    return () => window.removeEventListener('gmbk:unauthorized', onUnauthorized);
  }, [refreshProfile]);

  const login = async (identifier, password) => {
    const res = await apiClient.post('/auth/login', { identifier, password });
    const { token: newToken, user: loggedInUser } = res.data.data;
    localStorage.setItem(TOKEN_KEY, newToken);
    localStorage.setItem(USER_KEY, JSON.stringify(loggedInUser));
    setToken(newToken);
    setUser(loggedInUser);
    return loggedInUser;
  };

  const hasRole = (...roles) => Boolean(user && roles.includes(user.roleCode));

  const hasPermission = (...perms) => {
    if (!user) return false;
    if (user.roleCode === 'SUPER_ADMIN') return true;
    return perms.every((p) => user.permissions?.includes(p));
  };

  const isPendingUser = Boolean(
    user && (user.roleCode === 'PENDING_MEMBER' || user.approvalStatus === 'PENDING' || user.approvalStatus === 'NEEDS_INFORMATION')
  );

  return (
    <AuthContext.Provider
      value={{
        token,
        user,
        loading,
        isAuthenticated: Boolean(token && user),
        isPendingUser,
        login,
        logout,
        refreshProfile,
        hasRole,
        hasPermission,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
