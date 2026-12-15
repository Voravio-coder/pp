import crypto from 'node:crypto';
import fs from 'node:fs';
import { Router } from 'express';
import { and, desc, eq, isNull, notInArray, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  activities,
  activityParticipants,
  announcements,
  auditLogs,
  calendarEvents,
  documentationAlbums,
  documentationPhotos,
  governanceTerms,
  inventoryItems,
  inventoryLoans,
  letters,
  members,
  notificationReads,
  notifications,
  orgSettings,
  passwordResets,
  sheetsSyncLogs,
  transactionRevisions,
  transactions,
  uploadedFiles,
  users,
} from '../../db/schema.ts';
import { hasPermission, USER_ROLES } from '../../shared/rbac.ts';
import {
  type AuthRequest,
  optionalAuth,
  requireAuth,
  requirePermission,
  writeAuditLog,
} from '../auth-middleware.ts';
import { ensureInitialOrgData } from '../seed.ts';
import {
  hashResetToken,
  resolveSafeUploadPath,
  sanitizeSafeUrl,
  uploadMiddleware,
} from '../security.ts';

export const coreRouter = Router();

coreRouter.get('/dashboard', optionalAuth, async (req: AuthRequest, res) => {
  try {
    await ensureInitialOrgData();
    const user = req.authUser;
    const canViewFinance = user ? hasPermission(user.role, 'finance:read') : true;
    const canViewMembersPii = user ? hasPermission(user.role, 'members:read_pii') : false;

    const [memberStats] = await db
      .select({
        total: sql<number>`count(*) filter (where is_deleted = false)::int`,
        active: sql<number>`count(*) filter (where is_deleted = false and status = 'aktif')::int`,
      })
      .from(members);

    const [govStats] = await db
      .select({
        activeOfficers: sql<number>`count(*) filter (where is_current = true)::int`,
      })
      .from(governanceTerms);

    const [activityStats] = await db
      .select({
        total: sql<number>`count(*) filter (where is_deleted = false)::int`,
        planned: sql<number>`count(*) filter (where is_deleted = false and status = 'direncanakan')::int`,
        pending: sql<number>`count(*) filter (where is_deleted = false and status = 'menunggu_persetujuan')::int`,
        ongoing: sql<number>`count(*) filter (where is_deleted = false and status = 'berlangsung')::int`,
        completed: sql<number>`count(*) filter (where is_deleted = false and status = 'selesai')::int`,
      })
      .from(activities);

    const upcomingActivities = await db
      .select({
        id: activities.id,
        title: activities.title,
        category: activities.category,
        location: activities.location,
        startAt: activities.startAt,
        status: activities.status,
      })
      .from(activities)
      .where(and(eq(activities.isDeleted, false), or(eq(activities.status, 'direncanakan'), eq(activities.status, 'berlangsung'), eq(activities.status, 'menunggu_persetujuan'))))
      .orderBy(activities.startAt)
      .limit(5);

    const upcomingCalendar = await db
      .select()
      .from(calendarEvents)
      .orderBy(calendarEvents.startAt)
      .limit(4);

    let financeSummary: {
      balance: number;
      totalIncome: number;
      totalExpense: number;
      pendingCount: number;
      recentTransactions: Array<typeof transactions.$inferSelect>;
    } | null = null;

    if (canViewFinance) {
      const deletedActs = await db
        .select({ id: activities.id })
        .from(activities)
        .where(eq(activities.isDeleted, true));
      const deletedActIds = deletedActs.map((a) => a.id);
      const activeTxCondition =
        deletedActIds.length > 0
          ? and(
              eq(transactions.isDeleted, false),
              or(isNull(transactions.activityId), notInArray(transactions.activityId, deletedActIds)),
            )
          : eq(transactions.isDeleted, false);

      const [cashAgg] = await db
        .select({
          totalIncome: sql<number>`coalesce(sum(case when type = 'pemasukan' and status = 'disetujui' then amount else 0 end), 0)::bigint`,
          totalExpense: sql<number>`coalesce(sum(case when type = 'pengeluaran' and status = 'disetujui' then amount else 0 end), 0)::bigint`,
          pendingCount: sql<number>`count(*) filter (where status = 'menunggu')::int`,
        })
        .from(transactions)
        .where(activeTxCondition);

      const recentTx = await db
        .select()
        .from(transactions)
        .where(activeTxCondition)
        .orderBy(desc(transactions.txDate), desc(transactions.id))
        .limit(5);

      const incomeNum = Number(cashAgg?.totalIncome ?? 0);
      const expenseNum = Number(cashAgg?.totalExpense ?? 0);
      financeSummary = {
        balance: incomeNum - expenseNum,
        totalIncome: incomeNum,
        totalExpense: expenseNum,
        pendingCount: cashAgg?.pendingCount ?? 0,
        recentTransactions: recentTx,
      };
    }

    const [inventoryStats] = await db
      .select({
        totalItems: sql<number>`count(*) filter (where is_deleted = false)::int`,
        totalUnits: sql<number>`coalesce(sum(case when is_deleted = false then quantity else 0 end), 0)::int`,
        availableUnits: sql<number>`coalesce(sum(case when is_deleted = false then available_quantity else 0 end), 0)::int`,
        needsMaintenance: sql<number>`count(*) filter (where is_deleted = false and condition != 'baik')::int`,
      })
      .from(inventoryItems);

    const [activeLoansStats] = await db
      .select({
        activeLoans: sql<number>`count(*) filter (where status = 'dipinjam')::int`,
        pendingLoans: sql<number>`count(*) filter (where status = 'menunggu')::int`,
      })
      .from(inventoryLoans);

    const recentAnnouncements = await db
      .select()
      .from(announcements)
      .where(and(eq(announcements.isDeleted, false), eq(announcements.status, 'dipublikasikan')))
      .orderBy(desc(announcements.isPriority), desc(announcements.publishedAt))
      .limit(4);

    const activeMembersList = await db
      .select({
        id: members.id,
        memberCode: members.memberCode,
        fullName: members.fullName,
        positionTitle: members.positionTitle,
        activityScore: members.activityScore,
        photoUrl: members.photoUrl,
        status: members.status,
      })
      .from(members)
      .where(eq(members.isDeleted, false))
      .orderBy(desc(members.activityScore))
      .limit(5);

    const allNotifs = await db
      .select()
      .from(notifications)
      .where(
        user
          ? or(isNull(notifications.targetUserId), eq(notifications.targetUserId, user.id))
          : isNull(notifications.targetUserId),
      )
      .orderBy(desc(notifications.createdAt))
      .limit(20);

    const readRows = user
      ? await db
          .select({ notificationId: notificationReads.notificationId })
          .from(notificationReads)
          .where(eq(notificationReads.userId, user.id))
      : [];
    const readSet = new Set(readRows.map((r) => r.notificationId));

    const visibleNotifs = allNotifs.filter((n) =>
      user
        ? !n.targetRole || n.targetRole === user.role || user.role !== 'anggota'
        : !n.targetRole,
    );
    const unreadNotifications = visibleNotifs.filter((n) => !readSet.has(n.id)).slice(0, 6);

    res.json({
      canViewFinance,
      canViewMembersPii,
      memberStats: memberStats ?? { total: 0, active: 0 },
      activeOfficers: govStats?.activeOfficers ?? 0,
      activityStats: activityStats ?? { total: 0, planned: 0, pending: 0, ongoing: 0, completed: 0 },
      upcomingActivities,
      upcomingCalendar,
      financeSummary,
      inventorySummary: {
        ...(inventoryStats ?? { totalItems: 0, totalUnits: 0, availableUnits: 0, needsMaintenance: 0 }),
        ...(activeLoansStats ?? { activeLoans: 0, pendingLoans: 0 }),
      },
      recentAnnouncements,
      topActiveMembers: activeMembersList,
      unreadNotifications,
      unreadCount: visibleNotifs.filter((n) => !readSet.has(n.id)).length,
    });
  } catch (error) {
    console.error('Dashboard aggregation error:', error);
    res.status(500).json({ error: 'Gagal memuat ringkasan dashboard.' });
  }
});

// Notifications
coreRouter.get('/notifications', optionalAuth, async (req: AuthRequest, res) => {
  try {
    await ensureInitialOrgData();
    const user = req.authUser;
    const rows = await db
      .select()
      .from(notifications)
      .where(
        user
          ? or(isNull(notifications.targetUserId), eq(notifications.targetUserId, user.id))
          : isNull(notifications.targetUserId),
      )
      .orderBy(desc(notifications.createdAt))
      .limit(50);

    const readRows = user
      ? await db
          .select({ notificationId: notificationReads.notificationId })
          .from(notificationReads)
          .where(eq(notificationReads.userId, user.id))
      : [];
    const readSet = new Set(readRows.map((r) => r.notificationId));

    const filtered = rows
      .filter((n) =>
        user
          ? !n.targetRole || n.targetRole === user.role || user.role !== 'anggota'
          : !n.targetRole,
      )
      .map((n) => ({ ...n, isRead: user ? readSet.has(n.id) : true }));

    res.json({
      notifications: filtered,
      unreadCount: user ? filtered.filter((n) => !n.isRead).length : 0,
    });
  } catch (error) {
    console.error('Failed to fetch notifications:', error);
    res.status(500).json({ error: 'Gagal memuat notifikasi.' });
  }
});

coreRouter.post('/notifications/:id/read', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params['id']);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'ID notifikasi tidak valid.' });
      return;
    }

    const targetNotif = await db
      .select({ id: notifications.id })
      .from(notifications)
      .where(eq(notifications.id, id))
      .limit(1);
    if (targetNotif.length === 0) {
      res.status(404).json({ error: 'Notifikasi tidak ditemukan.' });
      return;
    }

    const existing = await db
      .select()
      .from(notificationReads)
      .where(and(eq(notificationReads.notificationId, id), eq(notificationReads.userId, req.authUser!.id)))
      .limit(1);

    if (existing.length === 0) {
      await db.insert(notificationReads).values({
        notificationId: id,
        userId: req.authUser!.id,
      });
    }
    res.json({ ok: true });
  } catch (error) {
    console.error('Mark notification read error:', error);
    res.status(500).json({ error: 'Gagal menandai notifikasi.' });
  }
});

coreRouter.post('/notifications/read-all', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const rows = await db
      .select({ id: notifications.id, targetRole: notifications.targetRole })
      .from(notifications)
      .where(or(isNull(notifications.targetUserId), eq(notifications.targetUserId, user.id)));

    const readRows = await db
      .select({ notificationId: notificationReads.notificationId })
      .from(notificationReads)
      .where(eq(notificationReads.userId, user.id));
    const readSet = new Set(readRows.map((r) => r.notificationId));

    const toInsert = rows
      .filter((n) => (!n.targetRole || n.targetRole === user.role || user.role !== 'anggota') && !readSet.has(n.id))
      .map((n) => ({ notificationId: n.id, userId: user.id }));

    if (toInsert.length > 0) {
      await db.insert(notificationReads).values(toInsert);
    }

    res.json({ ok: true });
  } catch (error) {
    console.error('Mark all notifications read error:', error);
    res.status(500).json({ error: 'Gagal menandai seluruh notifikasi.' });
  }
});

function inferMimeFromFilename(filename: string, rawMime?: string | null): string {
  const cleaned = (rawMime || '').toLowerCase().split(';')[0].trim();
  if (cleaned && cleaned !== 'application/octet-stream') {
    return cleaned === 'image/jpg' ? 'image/jpeg' : cleaned;
  }
  const lower = filename.toLowerCase();
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.mp4')) return 'video/mp4';
  if (lower.endsWith('.webm')) return 'video/webm';
  if (lower.endsWith('.mov')) return 'video/quicktime';
  if (lower.endsWith('.mkv')) return 'video/x-matroska';
  if (lower.endsWith('.ogv')) return 'video/ogg';
  return 'application/octet-stream';
}

// Secure file upload & authenticated file serving
coreRouter.post('/upload', requireAuth, (req: AuthRequest, res) => {
  uploadMiddleware.single('file')(req, res, async (err: unknown) => {
    if (err) {
      let msg = err instanceof Error ? err.message : 'Unggahan file gagal.';
      if ((err as { code?: string })?.code === 'LIMIT_FILE_SIZE' || /file too large/i.test(msg)) {
        msg = 'Ukuran file terlalu besar. Pastikan foto di bawah 4 MB atau kompres terlebih dahulu.';
      }
      res.status(400).json({ error: msg });
      return;
    }
    if (!req.file) {
      res.status(400).json({ error: 'Tidak ada file yang diunggah.' });
      return;
    }

    const effectiveMime = inferMimeFromFilename(req.file.filename, req.file.mimetype);
    if (req.file.size <= 10 * 1024 * 1024) {
      try {
        const buffer = await fs.promises.readFile(req.file.path);
        await db
          .insert(uploadedFiles)
          .values({
            filename: req.file.filename,
            mimetype: effectiveMime,
            size: req.file.size,
            dataBase64: buffer.toString('base64'),
          })
          .onConflictDoUpdate({
            target: uploadedFiles.filename,
            set: {
              mimetype: effectiveMime,
              size: req.file.size,
              dataBase64: buffer.toString('base64'),
            },
          });
      } catch (persistErr) {
        console.error('Persist upload to database failed (disk fallback active):', persistErr);
      }
    }

    const url = `/api/files/${req.file.filename}`;
    await writeAuditLog({
      req,
      action: 'UPLOAD_FILE',
      entityType: 'files',
      entityId: req.file.filename,
      details: `Mengunggah berkas (${effectiveMime}, ${req.file.size} bytes)`,
    });

    res.status(201).json({
      url,
      filename: req.file.filename,
      mimetype: effectiveMime,
      size: req.file.size,
    });
  });
});

coreRouter.get('/files/:filename', optionalAuth, async (req, res) => {
  const filename = req.params['filename'] ?? '';
  const safePath = resolveSafeUploadPath(filename);
  if (!safePath) {
    res.status(404).json({ error: 'Berkas tidak ditemukan.' });
    return;
  }

  if (fs.existsSync(safePath)) {
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.sendFile(safePath);
    return;
  }

  try {
    const [record] = await db
      .select({
        mimetype: uploadedFiles.mimetype,
        dataBase64: uploadedFiles.dataBase64,
      })
      .from(uploadedFiles)
      .where(eq(uploadedFiles.filename, filename))
      .limit(1);

    if (!record) {
      res.status(404).json({ error: 'Berkas tidak ditemukan.' });
      return;
    }

    const fileBuffer = Buffer.from(record.dataBase64, 'base64');
    fs.promises.writeFile(safePath, fileBuffer).catch(() => {
      // Best-effort local temp cache restore
    });

    res.setHeader('Content-Type', inferMimeFromFilename(filename, record.mimetype));
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.send(fileBuffer);
  } catch (error) {
    console.error('Serve persisted file error:', error);
    res.status(500).json({ error: 'Gagal memuat berkas.' });
  }
});

// Admin: Users & Roles Management
coreRouter.get('/admin/users', requireAuth, requirePermission('users:manage'), async (_req, res) => {
  try {
    const rows = await db
      .select({
        id: users.id,
        uid: users.uid,
        email: users.email,
        displayName: users.displayName,
        role: users.role,
        avatarUrl: users.avatarUrl,
        isActive: users.isActive,
        memberId: users.memberId,
        divisionId: users.divisionId,
        lastLoginAt: users.lastLoginAt,
        createdAt: users.createdAt,
      })
      .from(users)
      .orderBy(desc(users.createdAt));

    res.json({ users: rows });
  } catch (error) {
    console.error('List users error:', error);
    res.status(500).json({ error: 'Gagal memuat daftar pengguna.' });
  }
});

const updateUserRoleSchema = z.object({
  role: z.enum(USER_ROLES),
  isActive: z.boolean().optional(),
  divisionId: z.number().int().positive().nullable().optional(),
  memberId: z.number().int().positive().nullable().optional(),
});

coreRouter.patch('/admin/users/:id', requireAuth, requirePermission('users:manage'), async (req: AuthRequest, res) => {
  try {
    const targetId = Number(req.params['id']);
    if (!Number.isInteger(targetId) || targetId <= 0) {
      res.status(400).json({ error: 'ID pengguna tidak valid.' });
      return;
    }

    const parsed = updateUserRoleSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Data peran tidak valid.' });
      return;
    }

    if (targetId === req.authUser!.id && parsed.data.role === 'anggota') {
      res.status(400).json({ error: 'Anda tidak dapat menurunkan peran pengurus milik sendiri menjadi anggota biasa.' });
      return;
    }

    const [updated] = await db
      .update(users)
      .set({
        role: parsed.data.role,
        isActive: parsed.data.isActive ?? true,
        divisionId: parsed.data.divisionId === undefined ? undefined : parsed.data.divisionId,
        memberId: parsed.data.memberId === undefined ? undefined : parsed.data.memberId,
        updatedAt: new Date(),
      })
      .where(eq(users.id, targetId))
      .returning({
        id: users.id,
        email: users.email,
        displayName: users.displayName,
        role: users.role,
        isActive: users.isActive,
      });

    if (!updated) {
      res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
      return;
    }

    await writeAuditLog({
      req,
      action: 'UPDATE_USER_ROLE',
      entityType: 'users',
      entityId: updated.id,
      details: `Mengubah peran ${updated.email} menjadi ${updated.role} (aktif=${updated.isActive})`,
    });

    res.json({ user: updated });
  } catch (error) {
    console.error('Update user role error:', error);
    res.status(500).json({ error: 'Gagal memperbarui peran pengguna.' });
  }
});

// Admin generates one-time reset code securely for a local credential user
coreRouter.post('/admin/users/:id/reset-token', requireAuth, requirePermission('users:manage'), async (req: AuthRequest, res) => {
  try {
    const targetId = Number(req.params['id']);
    if (!Number.isInteger(targetId) || targetId <= 0) {
      res.status(400).json({ error: 'ID pengguna tidak valid.' });
      return;
    }

    const targetRows = await db.select().from(users).where(eq(users.id, targetId)).limit(1);
    if (targetRows.length === 0) {
      res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
      return;
    }

    const rawToken = crypto.randomBytes(6).toString('hex').toUpperCase();
    const tokenHash = hashResetToken(rawToken);
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000);

    await db.insert(passwordResets).values({
      userId: targetId,
      tokenHash,
      expiresAt,
    });

    await writeAuditLog({
      req,
      action: 'ISSUE_PASSWORD_RESET',
      entityType: 'users',
      entityId: targetId,
      details: `Menerbitkan kode reset sementara untuk ${targetRows[0].email}`,
    });

    res.json({
      resetToken: rawToken,
      expiresAt: expiresAt.toISOString(),
    });
  } catch (error) {
    console.error('Issue reset token error:', error);
    res.status(500).json({ error: 'Gagal menerbitkan kode reset.' });
  }
});

// Audit Logs
coreRouter.get('/admin/audit-logs', requireAuth, requirePermission('audit:read'), async (req, res) => {
  try {
    const page = Math.max(1, Number(req.query['page'] || 1));
    const limit = Math.min(50, Math.max(10, Number(req.query['limit'] || 20)));
    const offset = (page - 1) * limit;

    const rows = await db
      .select()
      .from(auditLogs)
      .orderBy(desc(auditLogs.createdAt))
      .limit(limit)
      .offset(offset);

    const [countRow] = await db.select({ total: sql<number>`count(*)::int` }).from(auditLogs);

    res.json({
      logs: rows,
      total: countRow?.total ?? 0,
      page,
      limit,
    });
  } catch (error) {
    console.error('Audit log fetch error:', error);
    res.status(500).json({ error: 'Gagal memuat log audit.' });
  }
});

// Reset transactional & history data while preserving pengurus, divisions, and org settings
coreRouter.post(
  '/admin/reset-data',
  requireAuth,
  requirePermission('settings:manage'),
  async (_req: AuthRequest, res) => {
    try {
      const summary = await db.transaction(async (tx) => {
        await tx.delete(transactionRevisions);
        await tx.delete(transactions);
        await tx.delete(sheetsSyncLogs);
        await tx.delete(documentationPhotos);
        await tx.delete(documentationAlbums);
        await tx.delete(activityParticipants);
        await tx.delete(activities);
        await tx.delete(inventoryLoans);
        await tx.delete(inventoryItems);
        await tx.delete(letters);
        await tx.delete(announcements);
        await tx.delete(calendarEvents);
        await tx.delete(notificationReads);
        await tx.delete(notifications);
        await tx.delete(auditLogs);

        const [userRefs, govRefs] = await Promise.all([
          tx.select({ memberId: users.memberId }).from(users),
          tx.select({ memberId: governanceTerms.memberId }).from(governanceTerms),
        ]);
        const keepMemberIds = Array.from(
          new Set(
            [...userRefs, ...govRefs]
              .map((r) => r.memberId)
              .filter((id): id is number => typeof id === 'number' && id > 0),
          ),
        );

        if (keepMemberIds.length > 0) {
          await tx.delete(members).where(notInArray(members.id, keepMemberIds));
        } else {
          await tx.delete(members);
        }

        const remainingMembers = await tx
          .select({ id: members.id, fullName: members.fullName, positionTitle: members.positionTitle })
          .from(members);

        return { preservedMembers: remainingMembers };
      });

      res.json({ ok: true, ...summary });
    } catch (error) {
      console.error('Reset database error:', error);
      res.status(500).json({ error: 'Gagal mereset database.' });
    }
  },
);

// Organization settings
coreRouter.get('/settings', optionalAuth, async (_req, res) => {
  try {
    await ensureInitialOrgData();
    const rows = await db.select().from(orgSettings).limit(1);
    res.json({ settings: rows[0] ?? null });
  } catch (error) {
    console.error('Get settings error:', error);
    res.status(500).json({ error: 'Gagal memuat pengaturan organisasi.' });
  }
});

const updateSettingsSchema = z.object({
  orgName: z.string().trim().min(3).max(120),
  subUnit: z.string().trim().min(2).max(120),
  district: z.string().trim().min(2).max(100),
  city: z.string().trim().min(2).max(100),
  activePeriod: z.string().trim().min(4).max(30),
  address: z.string().trim().min(5).max(300),
  contactEmail: z.string().trim().max(120).optional().default(''),
  contactPhone: z.string().trim().max(30).optional().default(''),
  allowRegistration: z.boolean(),
  emblemUrl: z.string().trim().max(500).optional(),
});

coreRouter.patch('/settings', requireAuth, requirePermission('settings:manage'), async (req: AuthRequest, res) => {
  try {
    const parsed = updateSettingsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Pengaturan tidak valid.' });
      return;
    }

    const rows = await db.select().from(orgSettings).limit(1);
    if (rows.length === 0) {
      res.status(404).json({ error: 'Data pengaturan organisasi belum tersedia.' });
      return;
    }

    const safeEmblem = parsed.data.emblemUrl ? sanitizeSafeUrl(parsed.data.emblemUrl) : undefined;
    const [updated] = await db
      .update(orgSettings)
      .set({
        orgName: parsed.data.orgName,
        subUnit: parsed.data.subUnit,
        district: parsed.data.district,
        city: parsed.data.city,
        activePeriod: parsed.data.activePeriod,
        address: parsed.data.address,
        contactEmail: parsed.data.contactEmail ?? '',
        contactPhone: parsed.data.contactPhone ?? '',
        allowRegistration: parsed.data.allowRegistration,
        ...(safeEmblem ? { emblemUrl: safeEmblem } : {}),
        updatedAt: new Date(),
      })
      .where(eq(orgSettings.id, rows[0].id))
      .returning();

    await writeAuditLog({
      req,
      action: 'UPDATE_ORG_SETTINGS',
      entityType: 'org_settings',
      entityId: updated.id,
      details: `Memperbarui profil & pengaturan organisasi (${updated.orgName}, registrasi=${updated.allowRegistration})`,
    });

    res.json({ settings: updated });
  } catch (error) {
    console.error('Update settings error:', error);
    res.status(500).json({ error: 'Gagal menyimpan pengaturan organisasi.' });
  }
});
