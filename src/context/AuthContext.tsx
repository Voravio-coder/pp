import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  auth,
  authFetch,
  clearGoogleAccessToken,
  connectGoogleSheetsAccess,
  getGoogleAccessToken,
  logOutFirebase,
  setMemorySessionToken,
  signInWithGoogle,
} from '../lib/firebase';
import type { Permission, UserRole } from '../shared/rbac';

export interface UserProfile {
  id: number;
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  avatarUrl: string | null;
  isActive: boolean;
  memberId: number | null;
  divisionId: number | null;
}

export interface OrgSettingsData {
  id?: number;
  orgName: string;
  subUnit: string;
  district?: string;
  city: string;
  activePeriod: string;
  address?: string;
  contactEmail?: string;
  contactPhone?: string;
  allowRegistration: boolean;
  emblemUrl: string;
  sheetsSpreadsheetId?: string | null;
  sheetsSpreadsheetUrl?: string | null;
  sheetsLastSyncedAt?: string | null;
  sheetsLastSyncError?: string | null;
}

export interface LoginHistoryRow {
  id: number;
  loginMethod: string;
  ipAddress: string;
  userAgent: string;
  status: string;
  createdAt: string;
}

interface AuthContextValue {
  loading: boolean;
  user: UserProfile | null;
  hasPassword: boolean;
  permissions: Set<Permission>;
  orgConfig: OrgSettingsData;
  loginHistory: LoginHistoryRow[];
  sheetsConnected: boolean;
  can: (perm: Permission) => boolean;
  refreshSession: () => Promise<void>;
  connectGoogleSheets: () => Promise<string>;
  markSheetsDisconnected: () => void;
  loginGoogle: () => Promise<void>;
  loginLocal: (email: string, password: string) => Promise<void>;
  registerLocal: (displayName: string, email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
}

const DEFAULT_ORG: OrgSettingsData = {
  orgName: 'Karang Taruna Bhakti Mandiri',
  subUnit: 'Unit RW 05 Kelurahan Cempaka Baru',
  city: 'Jakarta Pusat',
  activePeriod: '2024–2027',
  allowRegistration: true,
  emblemUrl: '/src/assets/images/kt_emblem_logo_1797263663313.jpg',
};

const AuthContext = createContext<AuthContextValue>({
  loading: true,
  user: null,
  hasPassword: false,
  permissions: new Set(),
  orgConfig: DEFAULT_ORG,
  loginHistory: [],
  sheetsConnected: false,
  can: () => false,
  refreshSession: async () => {},
  connectGoogleSheets: async () => '',
  markSheetsDisconnected: () => {},
  loginGoogle: async () => {},
  loginLocal: async () => {},
  registerLocal: async () => {},
  logout: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [hasPassword, setHasPassword] = useState(false);
  const [permissions, setPermissions] = useState<Set<Permission>>(new Set());
  const [orgConfig, setOrgConfig] = useState<OrgSettingsData>(DEFAULT_ORG);
  const [loginHistory, setLoginHistory] = useState<LoginHistoryRow[]>([]);
  const [sheetsConnected, setSheetsConnected] = useState<boolean>(() => Boolean(getGoogleAccessToken()));

  const loadPublicConfig = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/public-config');
      if (res.ok) {
        const data = (await res.json()) as OrgSettingsData;
        setOrgConfig(data);
      }
    } catch {
      // Fallback to default display config
    }
  }, []);

  const refreshSession = useCallback(async () => {
    try {
      const res = await authFetch('/api/auth/me');
      if (res.ok) {
        const data = (await res.json()) as {
          user: UserProfile;
          hasPassword: boolean;
          permissions: Permission[];
          orgSettings: OrgSettingsData | null;
          loginHistory: LoginHistoryRow[];
        };
        setUser(data.user);
        setHasPassword(data.hasPassword);
        setPermissions(new Set(data.permissions));
        if (data.orgSettings) setOrgConfig(data.orgSettings);
        setLoginHistory(data.loginHistory ?? []);
        setSheetsConnected(Boolean(getGoogleAccessToken()));
        return;
      }
      setUser(null);
      setPermissions(new Set());
    } catch {
      setUser(null);
      setPermissions(new Set());
    }
  }, []);

  useEffect(() => {
    void loadPublicConfig();

    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      try {
        if (fbUser) {
          const idToken = await fbUser.getIdToken();
          const res = await fetch('/api/auth/google-sync', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${idToken}`,
              'X-Requested-With': 'SaktiTaruna',
            },
            credentials: 'include',
          });
          if (res.ok) {
            await refreshSession();
          } else {
            setUser(null);
          }
        } else {
          // Check if an HttpOnly cookie session is active
          const res = await fetch('/api/auth/me', {
            headers: { 'X-Requested-With': 'SaktiTaruna' },
            credentials: 'include',
          });
          if (res.ok) {
            const data = (await res.json()) as {
              user: UserProfile;
              hasPassword: boolean;
              permissions: Permission[];
              orgSettings: OrgSettingsData | null;
              loginHistory: LoginHistoryRow[];
            };
            setUser(data.user);
            setHasPassword(data.hasPassword);
            setPermissions(new Set(data.permissions));
            if (data.orgSettings) setOrgConfig(data.orgSettings);
            setLoginHistory(data.loginHistory ?? []);
          } else {
            setUser(null);
            setPermissions(new Set());
          }
        }
      } finally {
        setLoading(false);
      }
    });

    return () => unsub();
  }, [loadPublicConfig, refreshSession]);

  const connectGoogleSheets = useCallback(async () => {
    const token = await connectGoogleSheetsAccess();
    setSheetsConnected(true);
    await refreshSession();
    return token;
  }, [refreshSession]);

  const markSheetsDisconnected = useCallback(() => {
    clearGoogleAccessToken();
    setSheetsConnected(false);
  }, []);

  const loginGoogle = useCallback(async () => {
    const result = await signInWithGoogle();
    setSheetsConnected(Boolean(getGoogleAccessToken()));
    const idToken = await result.user.getIdToken();
    const res = await fetch('/api/auth/google-sync', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${idToken}`,
        'X-Requested-With': 'SaktiTaruna',
      },
      credentials: 'include',
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      await logOutFirebase();
      setSheetsConnected(false);
      throw new Error(data.error || 'Gagal masuk dengan Google.');
    }
    await refreshSession();
  }, [refreshSession]);

  const loginLocal = useCallback(
    async (email: string, password: string) => {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'SaktiTaruna',
        },
        credentials: 'include',
        body: JSON.stringify({ email, password }),
      });
      const data = (await res.json()) as { token?: string; error?: string };
      if (!res.ok || !data.token) {
        throw new Error(data.error || 'Email atau kata sandi tidak valid.');
      }
      setMemorySessionToken(data.token);
      await refreshSession();
    },
    [refreshSession],
  );

  const registerLocal = useCallback(
    async (displayName: string, email: string, password: string) => {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'SaktiTaruna',
        },
        credentials: 'include',
        body: JSON.stringify({ displayName, email, password }),
      });
      const data = (await res.json()) as { token?: string; error?: string };
      if (!res.ok || !data.token) {
        throw new Error(data.error || 'Gagal mendaftarkan akun.');
      }
      setMemorySessionToken(data.token);
      await refreshSession();
    },
    [refreshSession],
  );

  const logout = useCallback(async () => {
    setMemorySessionToken(null);
    clearGoogleAccessToken();
    setSheetsConnected(false);
    await fetch('/api/auth/logout', {
      method: 'POST',
      headers: { 'X-Requested-With': 'SaktiTaruna' },
      credentials: 'include',
    });
    await logOutFirebase();
    setUser(null);
    setPermissions(new Set());
  }, []);

  const can = useCallback((perm: Permission) => permissions.has(perm), [permissions]);

  return (
    <AuthContext.Provider
      value={{
        loading,
        user,
        hasPassword,
        permissions,
        orgConfig,
        loginHistory,
        sheetsConnected,
        can,
        refreshSession,
        connectGoogleSheets,
        markSheetsDisconnected,
        loginGoogle,
        loginLocal,
        registerLocal,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
