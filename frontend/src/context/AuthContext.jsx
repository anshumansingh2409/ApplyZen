import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { authService } from '../services/auth.service';

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(() => authService.getCurrentUser());
  const [loading, setLoading] = useState(true);

  const logout = useCallback(() => {
    setUser(null);
    authService.logout();
  }, []);

  useEffect(() => {
    let cancelled = false;

    const verifySession = async () => {
      if (!authService.isAuthenticated()) {
        if (!cancelled) {
          setUser(null);
          setLoading(false);
        }
        return;
      }

      // Immediately hydrate cached user so valid 6h sessions never flicker to login
      const cachedUser = authService.getCurrentUser();
      if (cachedUser && !cancelled) {
        setUser(cachedUser);
        setLoading(false);
      }

      try {
        const userData = await authService.getMe();
        if (!cancelled && userData) {
          setUser(userData);
          localStorage.setItem('applyzen_user', JSON.stringify(userData));
        }
      } catch (err) {
        // ONLY clear session if server explicitly returns 401 (expired/invalid token).
        // Do NOT log out on network blips, timeouts, or Render cold-start 502/503/504!
        const status = err?.response?.status;
        if (status === 401) {
          if (!cancelled) {
            setUser(null);
          }
          authService.logout();
        } else {
          console.warn('Could not refresh profile right now; keeping valid 6h session:', err?.message || err);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    verifySession();
    return () => {
      cancelled = true;
    };
  }, []);

  // Automatically log out once the 6-hour session window ends
  useEffect(() => {
    if (!user) return undefined;
    const expiresAt = authService.getSessionExpiry();
    if (!expiresAt) return undefined;
    const remainingMs = expiresAt - Date.now();
    if (remainingMs <= 0) {
      logout();
      return undefined;
    }
    const timer = setTimeout(() => {
      logout();
    }, remainingMs);

    const onVisibility = () => {
      if (document.visibilityState === 'visible' && authService.isSessionExpired()) {
        logout();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [user, logout]);

  const login = async (identifier, password) => {
    const res = await authService.login(identifier, password);
    setUser(res.user);
    return res;
  };

  const signup = async (email, password, fullName, username) => {
    const res = await authService.signup(email, password, fullName, username);
    if (res.user) {
      setUser(res.user);
    }
    return res;
  };

  const googleLogin = async (payload) => {
    const res = await authService.googleAuth(payload);
    if (res.user) {
      setUser(res.user);
    }
    return res;
  };

  const verifyEmail = async (payload) => {
    const res = await authService.verifyEmail(payload);
    if (res.user) {
      setUser(res.user);
    }
    return res;
  };

  const updateUser = (updatedFields) => {
    setUser((prev) => {
      const nextUser = { ...(prev || {}), ...updatedFields };
      try {
        localStorage.setItem('applyzen_user', JSON.stringify(nextUser));
      } catch {}
      return nextUser;
    });
  };

  const setAuthUser = (userData) => {
    setUser(userData);
    if (userData) {
      try {
        localStorage.setItem('applyzen_user', JSON.stringify(userData));
      } catch {}
    }
  };

  const isAuth = authService.isAuthenticated();
  const activeUser = isAuth ? user || authService.getCurrentUser() : null;

  return (
    <AuthContext.Provider
      value={{
        user: activeUser,
        loading,
        login,
        signup,
        googleLogin,
        verifyEmail,
        logout,
        updateUser,
        setAuthUser,
        isAuthenticated: Boolean(activeUser) && isAuth
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
