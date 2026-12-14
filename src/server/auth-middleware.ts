import type { NextFunction, Request, Response } from 'express';
import { eq, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { auditLogs, loginHistory, orgSettings, users } from '../db/schema.ts';
import { adminAuth } from '../lib/firebase-admin.ts';
import { hasPermission, isValidRole, type Permission, type UserRole } from '../shared/rbac.ts';
import { getClientIp, parseCookieValue, verifyLocalSessionToken } from './security.ts';

export interface AuthenticatedUser {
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

export interface AuthRequest extends Request {
  authUser?: AuthenticatedUser;
}

const OWNER_ADMIN_EMAIL = (process.env['SUPER_ADMIN_EMAIL'] || 'francescoramadhan48@gmail.com').toLowerCase();

export async function syncFirebaseUser(params: {
  uid: string;
  email: string;
  displayName?: string;
  avatarUrl?: string | null;
  recordLogin?: boolean;
  ipAddress?: string;
  userAgent?: string;
}): Promise<AuthenticatedUser> {
  const normalizedEmail = params.email.toLowerCase();

  // Check if any super_admin exists yet or if email matches owner
  const existingUser = await db.select().from(users).where(eq(users.uid, params.uid)).limit(1);

  if (existingUser.length > 0) {
    const current = existingUser[0];
    const [updated] = await db
      .update(users)
      .set({
        email: normalizedEmail,
        displayName: current.displayName || params.displayName || normalizedEmail.split('@')[0],
        avatarUrl: current.avatarUrl ?? params.avatarUrl ?? null,
        lastLoginAt: params.recordLogin ? new Date() : current.lastLoginAt,
        updatedAt: new Date(),
      })
      .where(eq(users.id, current.id))
      .returning();

    if (params.recordLogin) {
      await db.insert(loginHistory).values({
        userId: updated.id,
        loginMethod: 'google',
        ipAddress: params.ipAddress || 'unknown',
        userAgent: params.userAgent || 'unknown',
        status: 'success',
      });
    }

    return {
      id: updated.id,
      uid: updated.uid,
      email: updated.email,
      displayName: updated.displayName,
      role: isValidRole(updated.role) ? updated.role : 'anggota',
      avatarUrl: updated.avatarUrl,
      isActive: updated.isActive,
      memberId: updated.memberId,
      divisionId: updated.divisionId,
    };
  }

  // Also check if user row was pre-created by email (e.g. local registration)
  const existingByEmail = await db.select().from(users).where(eq(users.email, normalizedEmail)).limit(1);
  if (existingByEmail.length > 0) {
    const current = existingByEmail[0];
    const [updated] = await db
      .update(users)
      .set({
        uid: params.uid,
        avatarUrl: current.avatarUrl ?? params.avatarUrl ?? null,
        lastLoginAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(users.id, current.id))
      .returning();

    if (params.recordLogin) {
      await db.insert(loginHistory).values({
        userId: updated.id,
        loginMethod: 'google',
        ipAddress: params.ipAddress || 'unknown',
        userAgent: params.userAgent || 'unknown',
        status: 'success',
      });
    }

    return {
      id: updated.id,
      uid: updated.uid,
      email: updated.email,
      displayName: updated.displayName,
      role: isValidRole(updated.role) ? updated.role : 'anggota',
      avatarUrl: updated.avatarUrl,
      isActive: updated.isActive,
      memberId: updated.memberId,
      divisionId: updated.divisionId,
    };
  }

  const settingsRows = await db.select().from(orgSettings).limit(1);
  const allowRegistration = settingsRows[0]?.allowRegistration ?? false;

  if (normalizedEmail !== OWNER_ADMIN_EMAIL && !allowRegistration) {
    throw new Error('UNREGISTERED_OFFICER:Akun Google ini belum terdaftar sebagai pengurus Kumpulan Remaja.');
  }

  // Determine initial role: super_admin if owner email or no super_admin exists yet
  const adminCountRows = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(users)
    .where(eq(users.role, 'super_admin'));
  const hasSuperAdmin = (adminCountRows[0]?.count ?? 0) > 0;

  const initialRole: UserRole =
    normalizedEmail === OWNER_ADMIN_EMAIL || !hasSuperAdmin ? 'super_admin' : 'anggota';

  const [inserted] = await db
    .insert(users)
    .values({
      uid: params.uid,
      email: normalizedEmail,
      displayName: params.displayName || normalizedEmail.split('@')[0],
      role: initialRole,
      avatarUrl: params.avatarUrl ?? null,
      isActive: true,
      lastLoginAt: new Date(),
    })
    .onConflictDoUpdate({
      target: users.uid,
      set: {
        email: normalizedEmail,
        lastLoginAt: new Date(),
        updatedAt: new Date(),
      },
    })
    .returning();

  await db.insert(loginHistory).values({
    userId: inserted.id,
    loginMethod: 'google',
    ipAddress: params.ipAddress || 'unknown',
    userAgent: params.userAgent || 'unknown',
    status: 'success',
  });

  return {
    id: inserted.id,
    uid: inserted.uid,
    email: inserted.email,
    displayName: inserted.displayName,
    role: isValidRole(inserted.role) ? inserted.role : 'anggota',
    avatarUrl: inserted.avatarUrl,
    isActive: inserted.isActive,
    memberId: inserted.memberId,
    divisionId: inserted.divisionId,
  };
}

export async function authenticateToken(token: string): Promise<AuthenticatedUser | null> {
  // 1. Check local HMAC session token (prefix 'st.')
  if (token.startsWith('st.')) {
    const payload = verifyLocalSessionToken(token);
    if (!payload) return null;
    const rows = await db.select().from(users).where(eq(users.id, payload.userId)).limit(1);
    if (rows.length === 0 || !rows[0].isActive) return null;
    const u = rows[0];
    return {
      id: u.id,
      uid: u.uid,
      email: u.email,
      displayName: u.displayName,
      role: isValidRole(u.role) ? u.role : 'anggota',
      avatarUrl: u.avatarUrl,
      isActive: u.isActive,
      memberId: u.memberId,
      divisionId: u.divisionId,
    };
  }

  // 2. Verify Firebase ID Token cryptographically via firebase-admin
  const decoded = await adminAuth.verifyIdToken(token);
  const email = decoded.email;
  if (!email) return null;

  const existing = await db.select().from(users).where(eq(users.uid, decoded.uid)).limit(1);
  if (existing.length > 0) {
    const u = existing[0];
    if (!u.isActive) return null;
    return {
      id: u.id,
      uid: u.uid,
      email: u.email,
      displayName: u.displayName,
      role: isValidRole(u.role) ? u.role : 'anggota',
      avatarUrl: u.avatarUrl,
      isActive: u.isActive,
      memberId: u.memberId,
      divisionId: u.divisionId,
    };
  }

  return syncFirebaseUser({
    uid: decoded.uid,
    email,
    displayName: decoded.name || email.split('@')[0],
    avatarUrl: decoded.picture || null,
    recordLogin: false,
  });
}

export async function optionalAuth(req: AuthRequest, _res: Response, next: NextFunction): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    let token: string | null = null;

    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.slice('Bearer '.length).trim();
    } else {
      token = parseCookieValue(req.headers.cookie, 'st_session');
    }

    if (token) {
      const user = await authenticateToken(token);
      if (user) {
        req.authUser = user;
      }
    }
  } catch {
    // Ignore invalid/expired optional tokens and proceed in read-only guest mode
  }
  next();
}

export async function requireAuth(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    let token: string | null = null;
    let fromCookie = false;

    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.slice('Bearer '.length).trim();
    } else {
      token = parseCookieValue(req.headers.cookie, 'st_session');
      fromCookie = Boolean(token);
    }

    if (!token) {
      res.status(401).json({ error: 'Autentikasi diperlukan. Silakan masuk terlebih dahulu.' });
      return;
    }

    // CSRF defense when relying on cookie on state-changing requests
    if (fromCookie && !['GET', 'HEAD', 'OPTIONS'].includes(req.method.toUpperCase())) {
      const origin = req.headers.origin;
      const host = req.headers['x-forwarded-host'] || req.headers.host;
      const requestedWith = req.headers['x-requested-with'];
      let originHost: string | null = null;
      if (origin) {
        try {
          originHost = new URL(origin).host;
        } catch {
          originHost = null;
        }
      }
      if (!requestedWith && (!originHost || originHost !== host)) {
        res.status(403).json({ error: 'Permintaan lintas-origin tidak valid.' });
        return;
      }
    }

    const user = await authenticateToken(token);
    if (!user) {
      res.status(401).json({ error: 'Sesi tidak valid atau akun dinonaktifkan.' });
      return;
    }

    req.authUser = user;
    next();
  } catch (error) {
    console.error('Authentication verification failed:', error);
    res.status(401).json({ error: 'Token autentikasi tidak valid atau kedaluwarsa.' });
  }
}

export function requirePermission(permission: Permission) {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Autentikasi diperlukan.' });
      return;
    }
    if (!hasPermission(req.authUser.role, permission)) {
      res.status(403).json({
        error: 'Anda tidak memiliki hak akses untuk tindakan ini.',
      });
      return;
    }
    next();
  };
}

export async function writeAuditLog(params: {
  req: AuthRequest;
  action: string;
  entityType: string;
  entityId?: string | number | null;
  details: string;
}): Promise<void> {
  try {
    await db.insert(auditLogs).values({
      userId: params.req.authUser?.id ?? null,
      actorEmail: params.req.authUser?.email ?? 'system',
      actorRole: params.req.authUser?.role ?? 'system',
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId != null ? String(params.entityId) : null,
      details: params.details,
      ipAddress: getClientIp(params.req),
    });
  } catch (error) {
    console.error('Failed to write audit log:', error);
  }
}
