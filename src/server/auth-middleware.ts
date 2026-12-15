import type { NextFunction, Request, Response } from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { auditLogs, users } from '../db/schema.ts';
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

export const OWNER_ADMIN_EMAIL = (process.env['SUPER_ADMIN_EMAIL'] || '').trim().toLowerCase();

export async function authenticateToken(token: string): Promise<AuthenticatedUser | null> {
  if (!token.startsWith('st.')) return null;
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
