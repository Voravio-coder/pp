import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { authFetch, setMemorySessionToken } from '../lib/api';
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
  can: (perm: Permission) => boolean;
  refreshSession: () => Promise<void>;
  loginLocal: (email: string, password: string) => Promise<void>;
  registerLocal: (displayName: string, email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
}

const DEFAULT_ORG: OrgSettingsData = {
  orgName: 'Kumpulan Remaja',
  subUnit: 'RT 11 / RW 12 Perumahan Taman Edelweiss',
  district: 'Desa Satria Jaya',
  city: 'Kabupaten Bekasi',
  activePeriod: '2026-2027',
  address: 'Perumahan Taman Edelweiss RT 11 / RW 12, Desa Satria Jaya, Kabupaten Bekasi',
  allowRegistration: false,
  emblemUrl: '/src/assets/images/kr_emblem_logo_1797265879001.jpg',
};

const GUEST_READ_PERMISSIONS = new Set<Permission>([
  'members:read',
  'governance:read',
  'activities:read',
  'finance:read',
  'inventory:read',
  'letters:read',
  'announcements:read',
  'docs:read',
  'calendar:read',
  'reports:read',
]);

const AuthContext = createContext<AuthContextValue>({
  loading: true,
  user: null,
  hasPassword: false,
  permissions: new Set(),
  orgConfig: DEFAULT_ORG,
  loginHistory: [],
  can: () => false,
  refreshSession: async () => {},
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

  const loadPublicConfig = useCallback(async () => {
    try {
      const res = await authFetch('/api/auth/public-config');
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
    let active = true;
    void (async () => {
      try {
        await loadPublicConfig();
        const res = await authFetch('/api/auth/me');
        if (!active) return;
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
      } catch {
        if (active) {
          setUser(null);
          setPermissions(new Set());
        }
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [loadPublicConfig]);

  const loginLocal = useCallback(
    async (email: string, password: string) => {
      const res = await authFetch('/api/auth/login', {
        method: 'POST',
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
      const res = await authFetch('/api/auth/register', {
        method: 'POST',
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
    await authFetch('/api/auth/logout', {
      method: 'POST',
    });
    setUser(null);
    setPermissions(new Set());
  }, []);

  const can = useCallback(
    (perm: Permission) => (user ? permissions.has(perm) : GUEST_READ_PERMISSIONS.has(perm)),
    [user, permissions],
  );

  return (
    <AuthContext.Provider
      value={{
        loading,
        user,
        hasPassword,
        permissions,
        orgConfig,
        loginHistory,
        can,
        refreshSession,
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
