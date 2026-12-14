import crypto from 'node:crypto';
import { Router } from 'express';
import { desc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import { loginHistory, orgSettings, passwordResets, users } from '../../db/schema.ts';
import { getPermissionsForRole, isValidRole } from '../../shared/rbac.ts';
import {
  type AuthRequest,
  OWNER_ADMIN_EMAIL,
  requireAuth,
  syncGoogleUser,
  writeAuditLog,
} from '../auth-middleware.ts';
import { ensureInitialOrgData } from '../seed.ts';
import {
  clearAuthCookie,
  createRateLimiter,
  getClientIp,
  hashPassword,
  hashResetToken,
  sanitizeSafeUrl,
  setAuthCookie,
  signLocalSessionToken,
  verifyPassword,
} from '../security.ts';

export const authRouter = Router();

const authLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  maxRequests: 25,
  message: 'Terlalu banyak percobaan autentikasi. Mohon tunggu sebentar.',
});

authRouter.get('/public-config', async (_req, res) => {
  try {
    await ensureInitialOrgData();
    const rows = await db.select().from(orgSettings).limit(1);
    const settings = rows[0];
    res.json({
      orgName: settings?.orgName ?? 'Kumpulan Remaja',
      subUnit: settings?.subUnit ?? 'RT 11 / RW 12 Perumahan Taman Edelweiss',
      city: settings?.city ?? 'Kabupaten Bekasi',
      activePeriod: settings?.activePeriod ?? '2026-2027',
      emblemUrl: settings?.emblemUrl ?? '/src/assets/images/kr_emblem_logo_1797265879001.jpg',
      allowRegistration: settings?.allowRegistration ?? false,
    });
  } catch (error) {
    console.error('Failed to load public org config:', error);
    res.status(500).json({ error: 'Gagal memuat konfigurasi organisasi.' });
  }
});

authRouter.post('/google-sync', authLimiter, async (req, res) => {
  try {
    await ensureInitialOrgData();
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Token Google/Firebase tidak ditemukan.' });
      return;
    }

    const accessToken = authHeader.slice('Bearer '.length).trim();
    const googleRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!googleRes.ok) {
      res.status(401).json({ error: 'Token Google tidak valid atau kedaluwarsa.' });
      return;
    }

    const googleUser = (await googleRes.json()) as {
      sub?: string;
      email?: string;
      email_verified?: boolean;
      name?: string;
      picture?: string;
    };

    if (!googleUser.sub || !googleUser.email || googleUser.email_verified === false) {
      res.status(400).json({ error: 'Akun Google tidak memiliki alamat email terverifikasi.' });
      return;
    }

    const user = await syncGoogleUser({
      uid: `google_${googleUser.sub}`,
      email: googleUser.email,
      displayName: googleUser.name || googleUser.email.split('@')[0],
      avatarUrl: googleUser.picture || null,
      recordLogin: true,
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] || 'unknown',
    });

    if (!user.isActive) {
      res.status(403).json({ error: 'Akun Anda sedang dinonaktifkan oleh administrator.' });
      return;
    }

    const cookieToken = signLocalSessionToken({
      uid: user.uid,
      userId: user.id,
      email: user.email,
    });
    setAuthCookie(res, cookieToken);

    res.json({
      token: cookieToken,
      user,
      permissions: getPermissionsForRole(user.role),
    });
  } catch (error) {
    console.error('Google sync error:', error);
    const msg = error instanceof Error ? error.message : '';
    if (msg.startsWith('UNREGISTERED_OFFICER:')) {
      res.status(403).json({ error: msg.slice('UNREGISTERED_OFFICER:'.length) });
      return;
    }
    res.status(401).json({ error: 'Verifikasi akun Google gagal.' });
  }
});

const registerSchema = z.object({
  displayName: z.string().trim().min(3, 'Nama minimal 3 karakter').max(80),
  email: z.string().trim().email('Format email tidak valid').max(120),
  password: z.string().min(8, 'Kata sandi minimal 8 karakter').max(100),
});

authRouter.post('/register', authLimiter, async (req, res) => {
  try {
    await ensureInitialOrgData();
    const settingsRows = await db.select().from(orgSettings).limit(1);
    if (!settingsRows[0]?.allowRegistration) {
      res.status(403).json({ error: 'Pendaftaran mandiri saat ini ditutup oleh administrator.' });
      return;
    }

    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Data registrasi tidak valid.' });
      return;
    }

    const normalizedEmail = parsed.data.email.toLowerCase();
    const existing = await db.select().from(users).where(eq(users.email, normalizedEmail)).limit(1);
    if (existing.length > 0) {
      res.status(409).json({ error: 'Alamat email sudah terdaftar.' });
      return;
    }

    const adminCountRows = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(users)
      .where(eq(users.role, 'super_admin'));
    const hasSuperAdmin = (adminCountRows[0]?.count ?? 0) > 0;
    const role =
      !hasSuperAdmin && Boolean(OWNER_ADMIN_EMAIL) && normalizedEmail === OWNER_ADMIN_EMAIL
        ? 'super_admin'
        : 'anggota';

    const uid = `local_${crypto.randomUUID()}`;
    const passwordHash = hashPassword(parsed.data.password);

    const [created] = await db
      .insert(users)
      .values({
        uid,
        email: normalizedEmail,
        displayName: parsed.data.displayName,
        role,
        passwordHash,
        isActive: true,
        lastLoginAt: new Date(),
      })
      .returning();

    await db.insert(loginHistory).values({
      userId: created.id,
      loginMethod: 'register',
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] || 'unknown',
      status: 'success',
    });

    const token = signLocalSessionToken({
      uid: created.uid,
      userId: created.id,
      email: created.email,
    });
    setAuthCookie(res, token);

    const safeRole = isValidRole(created.role) ? created.role : 'anggota';
    res.status(201).json({
      token,
      user: {
        id: created.id,
        uid: created.uid,
        email: created.email,
        displayName: created.displayName,
        role: safeRole,
        avatarUrl: created.avatarUrl,
        isActive: created.isActive,
        memberId: created.memberId,
        divisionId: created.divisionId,
      },
      permissions: getPermissionsForRole(safeRole),
    });
  } catch (error) {
    console.error('Register error:', error);
    res.status(500).json({ error: 'Gagal memproses pendaftaran.' });
  }
});

const loginSchema = z.object({
  email: z.string().trim().email('Format email tidak valid'),
  password: z.string().min(1, 'Kata sandi wajib diisi'),
});

authRouter.post('/login', authLimiter, async (req, res) => {
  try {
    await ensureInitialOrgData();
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Input login tidak valid.' });
      return;
    }

    const normalizedEmail = parsed.data.email.toLowerCase();
    const rows = await db.select().from(users).where(eq(users.email, normalizedEmail)).limit(1);
    const user = rows[0];

    if (!user || !user.passwordHash || !verifyPassword(parsed.data.password, user.passwordHash)) {
      if (user) {
        await db.insert(loginHistory).values({
          userId: user.id,
          loginMethod: 'password',
          ipAddress: getClientIp(req),
          userAgent: req.headers['user-agent'] || 'unknown',
          status: 'failed',
        });
      }
      res.status(401).json({ error: 'Email atau kata sandi tidak sesuai.' });
      return;
    }

    if (!user.isActive) {
      res.status(403).json({ error: 'Akun Anda sedang dinonaktifkan oleh administrator.' });
      return;
    }

    await db
      .update(users)
      .set({ lastLoginAt: new Date(), updatedAt: new Date() })
      .where(eq(users.id, user.id));

    await db.insert(loginHistory).values({
      userId: user.id,
      loginMethod: 'password',
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] || 'unknown',
      status: 'success',
    });

    const token = signLocalSessionToken({
      uid: user.uid,
      userId: user.id,
      email: user.email,
    });
    setAuthCookie(res, token);

    const safeRole = isValidRole(user.role) ? user.role : 'anggota';
    res.json({
      token,
      user: {
        id: user.id,
        uid: user.uid,
        email: user.email,
        displayName: user.displayName,
        role: safeRole,
        avatarUrl: user.avatarUrl,
        isActive: user.isActive,
        memberId: user.memberId,
        divisionId: user.divisionId,
      },
      permissions: getPermissionsForRole(safeRole),
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Gagal memproses login.' });
  }
});

const resetSchema = z.object({
  email: z.string().trim().email(),
  token: z.string().trim().min(6),
  newPassword: z.string().min(8, 'Kata sandi baru minimal 8 karakter').max(100),
});

authRouter.post('/reset-password', authLimiter, async (req, res) => {
  try {
    const parsed = resetSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Data reset tidak valid.' });
      return;
    }

    const normalizedEmail = parsed.data.email.toLowerCase();
    const userRows = await db.select().from(users).where(eq(users.email, normalizedEmail)).limit(1);
    const user = userRows[0];
    if (!user) {
      res.status(400).json({ error: 'Token reset tidak valid atau sudah kedaluwarsa.' });
      return;
    }

    const tokenHash = hashResetToken(parsed.data.token);
    const resetRows = await db
      .select()
      .from(passwordResets)
      .where(eq(passwordResets.userId, user.id))
      .orderBy(desc(passwordResets.createdAt))
      .limit(5);

    const matched = resetRows.find(
      (r) => r.tokenHash === tokenHash && !r.usedAt && r.expiresAt.getTime() > Date.now(),
    );

    if (!matched) {
      res.status(400).json({ error: 'Token reset tidak valid atau sudah kedaluwarsa.' });
      return;
    }

    const newHash = hashPassword(parsed.data.newPassword);
    await db.transaction(async (tx) => {
      await tx
        .update(users)
        .set({ passwordHash: newHash, updatedAt: new Date() })
        .where(eq(users.id, user.id));
      await tx
        .update(passwordResets)
        .set({ usedAt: new Date() })
        .where(eq(passwordResets.id, matched.id));
    });

    res.json({ message: 'Kata sandi berhasil diperbarui. Silakan masuk dengan kata sandi baru.' });
  } catch (error) {
    console.error('Reset password error:', error);
    res.status(500).json({ error: 'Gagal memperbarui kata sandi.' });
  }
});

authRouter.post('/logout', (_req, res) => {
  clearAuthCookie(res);
  res.json({ ok: true });
});

authRouter.get('/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureInitialOrgData();
    const user = req.authUser!;
    const settingsRows = await db.select().from(orgSettings).limit(1);
    const historyRows = await db
      .select()
      .from(loginHistory)
      .where(eq(loginHistory.userId, user.id))
      .orderBy(desc(loginHistory.createdAt))
      .limit(10);

    const userRow = await db.select({ hasPassword: users.passwordHash }).from(users).where(eq(users.id, user.id)).limit(1);

    res.json({
      user,
      hasPassword: Boolean(userRow[0]?.hasPassword),
      permissions: getPermissionsForRole(user.role),
      orgSettings: settingsRows[0] ?? null,
      loginHistory: historyRows,
    });
  } catch (error) {
    console.error('Failed to fetch profile:', error);
    res.status(500).json({ error: 'Gagal memuat profil pengguna.' });
  }
});

const updateProfileSchema = z.object({
  displayName: z.string().trim().min(2).max(80),
  avatarUrl: z.string().trim().max(500).nullable().optional(),
});

authRouter.patch('/profile', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = updateProfileSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Data profil tidak valid.' });
      return;
    }

    const safeAvatar = parsed.data.avatarUrl !== undefined ? sanitizeSafeUrl(parsed.data.avatarUrl) : undefined;
    const updatePayload: { displayName: string; avatarUrl?: string | null; updatedAt: Date } = {
      displayName: parsed.data.displayName,
      updatedAt: new Date(),
    };
    if (safeAvatar !== undefined) {
      updatePayload.avatarUrl = safeAvatar;
    }

    const [updated] = await db
      .update(users)
      .set(updatePayload)
      .where(eq(users.id, req.authUser!.id))
      .returning();

    await writeAuditLog({
      req,
      action: 'UPDATE_PROFILE',
      entityType: 'users',
      entityId: updated.id,
      details: `Memperbarui profil pengguna ${updated.email}`,
    });

    res.json({
      user: {
        ...req.authUser!,
        displayName: updated.displayName,
        avatarUrl: updated.avatarUrl,
      },
    });
  } catch (error) {
    console.error('Profile update failed:', error);
    res.status(500).json({ error: 'Gagal memperbarui profil.' });
  }
});

const changePasswordSchema = z.object({
  currentPassword: z.string().optional(),
  newPassword: z.string().min(8, 'Kata sandi baru minimal 8 karakter').max(100),
});

authRouter.post('/change-password', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = changePasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Kata sandi tidak valid.' });
      return;
    }

    const userRows = await db.select().from(users).where(eq(users.id, req.authUser!.id)).limit(1);
    const currentUser = userRows[0];
    if (!currentUser) {
      res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
      return;
    }

    if (currentUser.passwordHash) {
      if (!parsed.data.currentPassword || !verifyPassword(parsed.data.currentPassword, currentUser.passwordHash)) {
        res.status(400).json({ error: 'Kata sandi saat ini tidak sesuai.' });
        return;
      }
    }

    const newHash = hashPassword(parsed.data.newPassword);
    await db
      .update(users)
      .set({ passwordHash: newHash, updatedAt: new Date() })
      .where(eq(users.id, currentUser.id));

    await writeAuditLog({
      req,
      action: 'CHANGE_PASSWORD',
      entityType: 'users',
      entityId: currentUser.id,
      details: 'Mengubah kata sandi akun lokal.',
    });

    res.json({ message: 'Kata sandi berhasil diperbarui.' });
  } catch (error) {
    console.error('Change password failed:', error);
    res.status(500).json({ error: 'Gagal mengubah kata sandi.' });
  }
});
