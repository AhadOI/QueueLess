import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, unwrap } from '../services/api';
import { reconnectSocket } from '../services/socket';
import type { OrganisationType, UserProfile } from '../types';

interface AuthCtx {
  user: UserProfile | null;
  loading: boolean;
  refresh: () => Promise<UserProfile | null>;
  login: (email: string, password: string) => Promise<UserProfile>;
  register: (data: { name: string; email: string; phone?: string; password: string }) => Promise<UserProfile>;
  registerOrganisation: (data: {
    name: string;
    email: string;
    phone?: string;
    password: string;
    organisation: {
      name: string;
      organisationType: OrganisationType;
      description?: string;
      address?: string;
      city?: string;
      contactPhone?: string;
      timezone?: string;
    };
  }) => Promise<UserProfile>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthCtx>(null as unknown as AuthCtx);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const data = await unwrap<{ user: UserProfile | null }>(api.get('/auth/session'));
      setUser(data.user);
      return data.user;
    } catch {
      setUser(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const login = async (email: string, password: string) => {
    await unwrap(api.post('/auth/login', { email, password }));
    reconnectSocket();
    const profile = await refresh();
    if (!profile) throw new Error('Could not load profile after login');
    return profile;
  };

  const register = async (data: { name: string; email: string; phone?: string; password: string }) => {
    await unwrap(api.post('/auth/register', data));
    reconnectSocket();
    const profile = await refresh();
    if (!profile) throw new Error('Could not load profile after registration');
    return profile;
  };

  const registerOrganisation = async (data: Parameters<AuthCtx['registerOrganisation']>[0]) => {
    await unwrap(api.post('/auth/register-organisation', data));
    reconnectSocket();
    const profile = await refresh();
    if (!profile) throw new Error('Could not load profile after registration');
    return profile;
  };

  const logout = async () => {
    try {
      await api.post('/auth/logout');
    } finally {
      setUser(null);
      reconnectSocket();
    }
  };

  return (
    <AuthContext.Provider value={{ user, loading, refresh, login, register, registerOrganisation, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);

export function homeRouteFor(user: UserProfile | null): string {
  if (!user) return '/';
  if (user.role === 'ADMIN') return '/admin';
  if (user.role === 'STAFF') return '/staff';
  return '/dashboard';
}
