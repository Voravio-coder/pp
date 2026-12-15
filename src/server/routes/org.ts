import { Router } from 'express';
import { and, desc, eq, ilike, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  activities,
  activityParticipants,
  divisions,
  documentationAlbums,
  governanceTerms,
  members,
  notifications,
  transactions,
} from '../../db/schema.ts';
import { hasPermission } from '../../shared/rbac.ts';
import {
  type AuthRequest,
  optionalAuth,
  requireAuth,
  requirePermission,
  writeAuditLog,
} from '../auth-middleware.ts';
import { sanitizeSafeUrl } from '../security.ts';

export const orgRouter = Router();

// Divisions
orgRouter.get('/divisions', optionalAuth, async (_req, res) => {
  try {
    const rows = await db.select().from(divisions).orderBy(divisions.displayOrder, divisions.id);
    res.json({ divisions: rows });
  } catch (error) {
    console.error('Get divisions error:', error);
    res.status(500).json({ error: 'Gagal memuat daftar bidang/divisi.' });
  }
});

// Members with pagination, search, status/division filters, and PII redaction
orgRouter.get('/members', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.authUser;
    const canSeePii = user ? hasPermission(user.role, 'members:read_pii') : false;

    const page = Math.max(1, Number(req.query['page'] || 1));
    const limit = Math.min(100, Math.max(5, Number(req.query['limit'] || 15)));
    const offset = (page - 1) * limit;
    const search = String(req.query['search'] || '').trim();
    const status = String(req.query['status'] || '').trim();
    const divisionId = Number(req.query['divisionId'] || 0);

    const conditions = [eq(members.isDeleted, false)];
    if (status && status !== 'semua') {
      conditions.push(eq(members.status, status));
    }
    if (divisionId > 0) {
      conditions.push(eq(members.divisionId, divisionId));
    }
    if (search) {
      const pattern = `%${search}%`;
      conditions.push(
        or(
          ilike(members.fullName, pattern),
          ilike(members.memberCode, pattern),
          ilike(members.positionTitle, pattern),
        )!,
      );
    }

    const whereClause = and(...conditions);

    const rows = await db
      .select({
        id: members.id,
        memberCode: members.memberCode,
        fullName: members.fullName,
        gender: members.gender,
        birthPlace: members.birthPlace,
        birthDate: members.birthDate,
        address: members.address,
        phone: members.phone,
        email: members.email,
        joinDate: members.joinDate,
        status: members.status,
        positionTitle: members.positionTitle,
        divisionId: members.divisionId,
        divisionName: divisions.name,
        photoUrl: members.photoUrl,
        activityScore: members.activityScore,
        bio: members.bio,
      })
      .from(members)
      .leftJoin(divisions, eq(members.divisionId, divisions.id))
      .where(whereClause)
      .orderBy(members.memberCode)
      .limit(limit)
      .offset(offset);

    const [countRow] = await db
      .select({ total: sql<number>`count(*)::int` })
      .from(members)
      .where(whereClause);

    const sanitizedRows = rows.map((row) => {
      if (canSeePii || (user && user.memberId === row.id)) {
        return row;
      }
      return {
        ...row,
        phone: 'Terlindungi',
        email: 'Terlindungi',
        address: 'Terlindungi (khusus pengurus berwenang)',
        birthPlace: '-',
        birthDate: '-',
      };
    });

    res.json({
      members: sanitizedRows,
      total: countRow?.total ?? 0,
      page,
      limit,
      canSeePii,
    });
  } catch (error) {
    console.error('Get members error:', error);
    res.status(500).json({ error: 'Gagal memuat data anggota.' });
  }
});

orgRouter.get('/members/:id', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params['id']);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'ID anggota tidak valid.' });
      return;
    }

    const rows = await db
      .select({
        id: members.id,
        memberCode: members.memberCode,
        fullName: members.fullName,
        gender: members.gender,
        birthPlace: members.birthPlace,
        birthDate: members.birthDate,
        address: members.address,
        phone: members.phone,
        email: members.email,
        joinDate: members.joinDate,
        status: members.status,
        positionTitle: members.positionTitle,
        divisionId: members.divisionId,
        divisionName: divisions.name,
        photoUrl: members.photoUrl,
        activityScore: members.activityScore,
        bio: members.bio,
      })
      .from(members)
      .leftJoin(divisions, eq(members.divisionId, divisions.id))
      .where(and(eq(members.id, id), eq(members.isDeleted, false)))
      .limit(1);

    if (rows.length === 0) {
      res.status(404).json({ error: 'Data anggota tidak ditemukan.' });
      return;
    }

    const member = rows[0];
    const canSeePii = req.authUser
      ? hasPermission(req.authUser.role, 'members:read_pii') || req.authUser.memberId === member.id
      : false;

    const participations = await db
      .select({
        id: activityParticipants.id,
        activityId: activities.id,
        activityTitle: activities.title,
        startAt: activities.startAt,
        category: activities.category,
        roleInActivity: activityParticipants.roleInActivity,
        committeeRole: activityParticipants.committeeRole,
        registrationStatus: activityParticipants.registrationStatus,
      })
      .from(activityParticipants)
      .innerJoin(activities, eq(activityParticipants.activityId, activities.id))
      .where(eq(activityParticipants.memberId, id))
      .orderBy(desc(activities.startAt));

    const governanceHistory = await db
      .select()
      .from(governanceTerms)
      .where(eq(governanceTerms.memberId, id))
      .orderBy(desc(governanceTerms.startDate));

    res.json({
      member: canSeePii
        ? member
        : {
            ...member,
            phone: 'Terlindungi',
            email: 'Terlindungi',
            address: 'Terlindungi',
            birthPlace: '-',
            birthDate: '-',
          },
      participations,
      governanceHistory,
      canSeePii,
    });
  } catch (error) {
    console.error('Get member detail error:', error);
    res.status(500).json({ error: 'Gagal memuat detail anggota.' });
  }
});

const memberPayloadSchema = z.object({
  memberCode: z.string().trim().min(3).max(40),
  fullName: z.string().trim().min(2).max(120),
  gender: z.enum(['L', 'P']),
  birthPlace: z.string().trim().min(2).max(80),
  birthDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal lahir YYYY-MM-DD'),
  address: z.string().trim().min(5).max(300),
  phone: z.string().trim().min(6).max(30),
  email: z.string().trim().email().max(120),
  joinDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal bergabung YYYY-MM-DD'),
  status: z.enum(['aktif', 'cuti', 'alumni', 'nonaktif']),
  positionTitle: z.string().trim().min(2).max(100),
  divisionId: z.number().int().positive().nullable().optional(),
  photoUrl: z.string().trim().max(500).nullable().optional(),
  activityScore: z.number().int().min(0).max(100).optional(),
  bio: z.string().trim().max(600).nullable().optional(),
});

orgRouter.post('/members', requireAuth, requirePermission('members:write'), async (req: AuthRequest, res) => {
  try {
    const parsed = memberPayloadSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Data anggota tidak valid.' });
      return;
    }

    const safePhoto = sanitizeSafeUrl(parsed.data.photoUrl);
    const [created] = await db
      .insert(members)
      .values({
        ...parsed.data,
        divisionId: parsed.data.divisionId ?? null,
        photoUrl: safePhoto,
        activityScore: parsed.data.activityScore ?? 75,
        bio: parsed.data.bio ?? null,
      })
      .returning();

    await writeAuditLog({
      req,
      action: 'CREATE_MEMBER',
      entityType: 'members',
      entityId: created.id,
      details: `Menambahkan anggota baru ${created.memberCode} - ${created.fullName}`,
    });

    res.status(201).json({ member: created });
  } catch (error) {
    console.error('Create member error:', error);
    res.status(400).json({ error: 'Gagal menyimpan anggota. Pastikan nomor anggota unik.' });
  }
});

orgRouter.patch('/members/:id', requireAuth, requirePermission('members:write'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params['id']);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'ID anggota tidak valid.' });
      return;
    }

    const parsed = memberPayloadSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Data perubahan tidak valid.' });
      return;
    }

    const safePhoto = parsed.data.photoUrl !== undefined ? sanitizeSafeUrl(parsed.data.photoUrl) : undefined;
    const [updated] = await db
      .update(members)
      .set({
        ...parsed.data,
        ...(safePhoto !== undefined ? { photoUrl: safePhoto } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(members.id, id), eq(members.isDeleted, false)))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Data anggota tidak ditemukan.' });
      return;
    }

    await writeAuditLog({
      req,
      action: 'UPDATE_MEMBER',
      entityType: 'members',
      entityId: updated.id,
      details: `Memperbarui data anggota ${updated.memberCode} - ${updated.fullName}`,
    });

    res.json({ member: updated });
  } catch (error) {
    console.error('Update member error:', error);
    res.status(500).json({ error: 'Gagal memperbarui data anggota.' });
  }
});

orgRouter.delete('/members/:id', requireAuth, requirePermission('members:delete'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params['id']);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'ID anggota tidak valid.' });
      return;
    }

    const [deleted] = await db
      .update(members)
      .set({ isDeleted: true, updatedAt: new Date() })
      .where(and(eq(members.id, id), eq(members.isDeleted, false)))
      .returning();

    if (!deleted) {
      res.status(404).json({ error: 'Anggota tidak ditemukan.' });
      return;
    }

    await writeAuditLog({
      req,
      action: 'DELETE_MEMBER',
      entityType: 'members',
      entityId: deleted.id,
      details: `Menghapus (soft-delete) anggota ${deleted.memberCode} - ${deleted.fullName}`,
    });

    res.json({ ok: true });
  } catch (error) {
    console.error('Delete member error:', error);
    res.status(500).json({ error: 'Gagal menghapus anggota.' });
  }
});

const importMembersSchema = z.object({
  rows: z.array(memberPayloadSchema).min(1).max(200),
});

orgRouter.post('/members/import', requireAuth, requirePermission('members:write'), async (req: AuthRequest, res) => {
  try {
    const parsed = importMembersSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Format impor anggota tidak valid.' });
      return;
    }

    const inserted = await db.transaction(async (tx) => {
      const results = [];
      for (const row of parsed.data.rows) {
        const [item] = await tx
          .insert(members)
          .values({
            ...row,
            divisionId: row.divisionId ?? null,
            photoUrl: sanitizeSafeUrl(row.photoUrl),
            activityScore: row.activityScore ?? 70,
          })
          .onConflictDoNothing({ target: members.memberCode })
          .returning();
        if (item) results.push(item);
      }
      return results;
    });

    await writeAuditLog({
      req,
      action: 'IMPORT_MEMBERS',
      entityType: 'members',
      details: `Mengimpor ${inserted.length} data anggota secara massal.`,
    });

    res.status(201).json({ importedCount: inserted.length });
  } catch (error) {
    console.error('Import members error:', error);
    res.status(500).json({ error: 'Gagal mengimpor data anggota.' });
  }
});

// Governance & Org Chart
orgRouter.get('/governance', optionalAuth, async (req, res) => {
  try {
    const termFilter = String(req.query['term'] || '').trim();
    const rows = await db
      .select({
        id: governanceTerms.id,
        termLabel: governanceTerms.termLabel,
        memberId: governanceTerms.memberId,
        officerName: governanceTerms.officerName,
        memberName: members.fullName,
        memberCode: members.memberCode,
        memberPhoto: members.photoUrl,
        positionLevel: governanceTerms.positionLevel,
        roleTitle: governanceTerms.roleTitle,
        divisionId: governanceTerms.divisionId,
        divisionName: divisions.name,
        parentPositionId: governanceTerms.parentPositionId,
        responsibilities: governanceTerms.responsibilities,
        startDate: governanceTerms.startDate,
        endDate: governanceTerms.endDate,
        isCurrent: governanceTerms.isCurrent,
      })
      .from(governanceTerms)
      .leftJoin(members, eq(governanceTerms.memberId, members.id))
      .leftJoin(divisions, eq(governanceTerms.divisionId, divisions.id))
      .where(termFilter ? eq(governanceTerms.termLabel, termFilter) : undefined)
      .orderBy(desc(governanceTerms.isCurrent), governanceTerms.positionLevel, governanceTerms.id);

    const positions = rows.map((r) => {
      const displayName = (r.officerName && r.officerName.trim()) || r.memberName || 'Pengurus';
      return {
        ...r,
        officerName: displayName,
        memberName: displayName,
        memberCode: r.memberCode || (r.positionLevel === 1 ? 'RT 11' : 'PENGURUS'),
      };
    });

    res.json({ positions });
  } catch (error) {
    console.error('Get governance error:', error);
    res.status(500).json({ error: 'Gagal memuat struktur kepengurusan.' });
  }
});

const governanceSchema = z.object({
  termLabel: z.string().trim().min(2).max(40).default('2026-2027'),
  memberId: z.number().int().positive().nullable().optional(),
  officerName: z.string().trim().min(2, 'Nama pengurus minimal 2 karakter').max(120).nullable().optional(),
  positionLevel: z.number().int().min(1).max(6),
  roleTitle: z.string().trim().min(2, 'Nama jabatan minimal 2 karakter').max(100),
  divisionId: z.number().int().positive().nullable().optional(),
  parentPositionId: z.number().int().positive().nullable().optional(),
  responsibilities: z.string().trim().max(500).optional().default(''),
  startDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/),
  isCurrent: z.boolean().default(true),
});

orgRouter.post('/governance', requireAuth, requirePermission('governance:write'), async (req: AuthRequest, res) => {
  try {
    const parsed = governanceSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Data jabatan tidak valid.' });
      return;
    }

    let resolvedOfficerName = parsed.data.officerName?.trim() || null;
    if (!resolvedOfficerName && parsed.data.memberId) {
      const memberRows = await db
        .select({ fullName: members.fullName })
        .from(members)
        .where(eq(members.id, parsed.data.memberId))
        .limit(1);
      resolvedOfficerName = memberRows[0]?.fullName ?? null;
    }

    if (!resolvedOfficerName) {
      res.status(400).json({ error: 'Nama pengurus atau anggota wajib diisi.' });
      return;
    }

    const responsibilities =
      parsed.data.responsibilities.trim() ||
      `Melaksanakan tugas dan tanggung jawab sebagai ${parsed.data.roleTitle}.`;

    const [created] = await db
      .insert(governanceTerms)
      .values({
        termLabel: parsed.data.termLabel,
        memberId: parsed.data.memberId ?? null,
        officerName: resolvedOfficerName,
        positionLevel: parsed.data.positionLevel,
        roleTitle: parsed.data.roleTitle,
        divisionId: parsed.data.divisionId ?? null,
        parentPositionId: parsed.data.parentPositionId ?? null,
        responsibilities,
        startDate: parsed.data.startDate,
        endDate: parsed.data.endDate,
        isCurrent: parsed.data.isCurrent,
      })
      .returning();

    await writeAuditLog({
      req,
      action: 'CREATE_GOVERNANCE_ROLE',
      entityType: 'governance_terms',
      entityId: created.id,
      details: `Menambahkan pengurus "${resolvedOfficerName}" sebagai ${created.roleTitle} (${created.termLabel})`,
    });

    res.status(201).json({ position: created });
  } catch (error) {
    console.error('Create governance error:', error);
    res.status(500).json({ error: 'Gagal menyimpan jabatan kepengurusan.' });
  }
});

orgRouter.patch('/governance/:id', requireAuth, requirePermission('governance:write'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params['id']);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'ID jabatan tidak valid.' });
      return;
    }

    const parsed = governanceSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Perubahan data pengurus tidak valid.' });
      return;
    }

    const patch: Record<string, unknown> = {};
    if (parsed.data.termLabel !== undefined) patch.termLabel = parsed.data.termLabel;
    if (parsed.data.memberId !== undefined) patch.memberId = parsed.data.memberId;
    if (parsed.data.positionLevel !== undefined) patch.positionLevel = parsed.data.positionLevel;
    if (parsed.data.roleTitle !== undefined) patch.roleTitle = parsed.data.roleTitle;
    if (parsed.data.divisionId !== undefined) patch.divisionId = parsed.data.divisionId;
    if (parsed.data.parentPositionId !== undefined) patch.parentPositionId = parsed.data.parentPositionId;
    if (parsed.data.startDate !== undefined) patch.startDate = parsed.data.startDate;
    if (parsed.data.endDate !== undefined) patch.endDate = parsed.data.endDate;
    if (parsed.data.isCurrent !== undefined) patch.isCurrent = parsed.data.isCurrent;
    if (parsed.data.responsibilities !== undefined) {
      patch.responsibilities =
        parsed.data.responsibilities.trim() ||
        `Melaksanakan tugas dan tanggung jawab sebagai ${parsed.data.roleTitle || 'pengurus'}.`;
    }

    if (parsed.data.officerName !== undefined) {
      const trimmedName = parsed.data.officerName?.trim() || null;
      if (!trimmedName && !parsed.data.memberId) {
        res.status(400).json({ error: 'Nama pengurus tidak boleh kosong.' });
        return;
      }
      patch.officerName = trimmedName;
    } else if (parsed.data.memberId) {
      const memberRows = await db
        .select({ fullName: members.fullName })
        .from(members)
        .where(eq(members.id, parsed.data.memberId))
        .limit(1);
      if (memberRows[0]?.fullName) {
        patch.officerName = memberRows[0].fullName;
      }
    }

    const [updated] = await db
      .update(governanceTerms)
      .set(patch)
      .where(eq(governanceTerms.id, id))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Data jabatan kepengurusan tidak ditemukan.' });
      return;
    }

    await writeAuditLog({
      req,
      action: 'UPDATE_GOVERNANCE_ROLE',
      entityType: 'governance_terms',
      entityId: updated.id,
      details: `Memperbarui pengurus "${updated.officerName || '-'}" pada jabatan ${updated.roleTitle}`,
    });

    res.json({ position: updated });
  } catch (error) {
    console.error('Update governance error:', error);
    res.status(500).json({ error: 'Gagal memperbarui jabatan kepengurusan.' });
  }
});

orgRouter.delete('/governance/:id', requireAuth, requirePermission('governance:write'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params['id']);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'ID jabatan tidak valid.' });
      return;
    }
    const [deleted] = await db.delete(governanceTerms).where(eq(governanceTerms.id, id)).returning();
    if (!deleted) {
      res.status(404).json({ error: 'Data jabatan kepengurusan tidak ditemukan.' });
      return;
    }
    await writeAuditLog({
      req,
      action: 'DELETE_GOVERNANCE_ROLE',
      entityType: 'governance_terms',
      entityId: id,
      details: `Menghapus entri kepengurusan "${deleted.officerName || ''}" (${deleted.roleTitle})`,
    });
    res.json({ ok: true });
  } catch (error) {
    console.error('Delete governance error:', error);
    res.status(500).json({ error: 'Gagal menghapus jabatan kepengurusan.' });
  }
});

// Activities & Event Management
orgRouter.get('/activities', optionalAuth, async (req, res) => {
  try {
    const status = String(req.query['status'] || '').trim();
    const category = String(req.query['category'] || '').trim();
    const search = String(req.query['search'] || '').trim();

    const conditions = [eq(activities.isDeleted, false)];
    if (status && status !== 'semua') conditions.push(eq(activities.status, status));
    if (category && category !== 'semua') conditions.push(eq(activities.category, category));
    if (search) {
      const pattern = `%${search}%`;
      conditions.push(or(ilike(activities.title, pattern), ilike(activities.location, pattern))!);
    }

    const rows = await db
      .select({
        id: activities.id,
        title: activities.title,
        description: activities.description,
        category: activities.category,
        location: activities.location,
        startAt: activities.startAt,
        endAt: activities.endAt,
        picMemberId: activities.picMemberId,
        picName: members.fullName,
        divisionId: activities.divisionId,
        divisionName: divisions.name,
        budgetPlanned: activities.budgetPlanned,
        contributionPerPerson: activities.contributionPerPerson,
        paymentDeadline: activities.paymentDeadline,
        targetParticipants: activities.targetParticipants,
        status: activities.status,
        coverImageUrl: activities.coverImageUrl,
        reportSummary: activities.reportSummary,
        completedAt: activities.completedAt,
        sheetsSyncStatus: activities.sheetsSyncStatus,
        sheetsLastSyncedAt: activities.sheetsLastSyncedAt,
        createdAt: activities.createdAt,
      })
      .from(activities)
      .leftJoin(members, eq(activities.picMemberId, members.id))
      .leftJoin(divisions, eq(activities.divisionId, divisions.id))
      .where(and(...conditions))
      .orderBy(desc(activities.startAt));

    const [counts, txAggs] = await Promise.all([
      db
        .select({
          activityId: activityParticipants.activityId,
          participantCount: sql<number>`count(*)::int`,
          presentCount: sql<number>`count(*) filter (where registration_status = 'hadir')::int`,
        })
        .from(activityParticipants)
        .groupBy(activityParticipants.activityId),
      db
        .select({
          activityId: transactions.activityId,
          totalIncome: sql<number>`coalesce(sum(case when type = 'pemasukan' and status = 'disetujui' and is_deleted = false then amount else 0 end), 0)::bigint`,
          totalExpense: sql<number>`coalesce(sum(case when type = 'pengeluaran' and status = 'disetujui' and is_deleted = false then amount else 0 end), 0)::bigint`,
        })
        .from(transactions)
        .where(eq(transactions.isDeleted, false))
        .groupBy(transactions.activityId),
    ]);

    const countMap = new Map(counts.map((c) => [c.activityId, c]));
    const txMap = new Map(txAggs.filter((t) => t.activityId !== null).map((t) => [t.activityId!, t]));

    res.json({
      activities: rows.map((r) => {
        const inc = Number(txMap.get(r.id)?.totalIncome ?? 0);
        const exp = Number(txMap.get(r.id)?.totalExpense ?? 0);
        return {
          ...r,
          participantCount: countMap.get(r.id)?.participantCount ?? 0,
          presentCount: countMap.get(r.id)?.presentCount ?? 0,
          totalIncome: inc,
          totalExpense: exp,
          remainingBalance: inc - exp,
        };
      }),
    });
  } catch (error) {
    console.error('Get activities error:', error);
    res.status(500).json({ error: 'Gagal memuat daftar kegiatan.' });
  }
});

orgRouter.get('/activities/:id', optionalAuth, async (req, res) => {
  try {
    const id = Number(req.params['id']);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'ID kegiatan tidak valid.' });
      return;
    }

    const rows = await db
      .select({
        id: activities.id,
        title: activities.title,
        description: activities.description,
        category: activities.category,
        location: activities.location,
        startAt: activities.startAt,
        endAt: activities.endAt,
        picMemberId: activities.picMemberId,
        picName: members.fullName,
        divisionId: activities.divisionId,
        divisionName: divisions.name,
        budgetPlanned: activities.budgetPlanned,
        contributionPerPerson: activities.contributionPerPerson,
        paymentDeadline: activities.paymentDeadline,
        targetParticipants: activities.targetParticipants,
        status: activities.status,
        coverImageUrl: activities.coverImageUrl,
        reportSummary: activities.reportSummary,
        completedAt: activities.completedAt,
        sheetsSyncStatus: activities.sheetsSyncStatus,
        sheetsLastSyncedAt: activities.sheetsLastSyncedAt,
      })
      .from(activities)
      .leftJoin(members, eq(activities.picMemberId, members.id))
      .leftJoin(divisions, eq(activities.divisionId, divisions.id))
      .where(and(eq(activities.id, id), eq(activities.isDeleted, false)))
      .limit(1);

    if (rows.length === 0) {
      res.status(404).json({ error: 'Kegiatan tidak ditemukan.' });
      return;
    }

    const participants = await db
      .select({
        id: activityParticipants.id,
        activityId: activityParticipants.activityId,
        memberId: activityParticipants.memberId,
        memberName: members.fullName,
        memberCode: members.memberCode,
        guestName: activityParticipants.guestName,
        roleInActivity: activityParticipants.roleInActivity,
        committeeRole: activityParticipants.committeeRole,
        targetContribution: activityParticipants.targetContribution,
        registrationStatus: activityParticipants.registrationStatus,
        checkedInAt: activityParticipants.checkedInAt,
      })
      .from(activityParticipants)
      .leftJoin(members, eq(activityParticipants.memberId, members.id))
      .where(eq(activityParticipants.activityId, id))
      .orderBy(activityParticipants.roleInActivity, activityParticipants.id);

    res.json({
      activity: rows[0],
      participants,
    });
  } catch (error) {
    console.error('Get activity detail error:', error);
    res.status(500).json({ error: 'Gagal memuat detail kegiatan.' });
  }
});

const activitySchema = z.object({
  title: z.string().trim().min(2, 'Nama agenda minimal 2 karakter.').max(150),
  description: z.string().trim().min(2, 'Deskripsi kegiatan minimal 2 karakter.').max(2000),
  category: z.string().trim().min(2, 'Kategori kegiatan minimal 2 karakter.').max(60),
  location: z.string().trim().min(2, 'Lokasi kegiatan minimal 2 karakter.').max(200),
  startAt: z.string().trim().min(10, 'Waktu mulai tidak valid.').max(40),
  endAt: z.string().trim().min(10, 'Waktu selesai tidak valid.').max(40),
  picMemberId: z.number().int().positive().nullable().optional(),
  divisionId: z.number().int().positive().nullable().optional(),
  budgetPlanned: z.number().int().min(0),
  contributionPerPerson: z.number().int().min(0).default(0),
  paymentDeadline: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  targetParticipants: z.number().int().min(1).max(5000),
  status: z.enum([
    'draft',
    'direncanakan',
    'menunggu_persetujuan',
    'berlangsung',
    'menunggu_penyelesaian_laporan',
    'selesai',
    'dibatalkan',
  ]),
  coverImageUrl: z.string().trim().max(500).nullable().optional(),
  reportSummary: z.string().trim().max(2000).nullable().optional(),
});

orgRouter.post('/activities', requireAuth, requirePermission('activities:write'), async (req: AuthRequest, res) => {
  try {
    const parsed = activitySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Data kegiatan tidak valid.' });
      return;
    }

    // Only approvers can set status directly to approved/ongoing unless user has activities:approve
    const requestedStatus = parsed.data.status;
    const canApprove = hasPermission(req.authUser!.role, 'activities:approve');
    const finalStatus =
      !canApprove && ['direncanakan', 'berlangsung', 'selesai'].includes(requestedStatus)
        ? 'menunggu_persetujuan'
        : requestedStatus;

    const created = await db.transaction(async (tx) => {
      const [act] = await tx
        .insert(activities)
        .values({
          ...parsed.data,
          status: finalStatus,
          picMemberId: parsed.data.picMemberId ?? null,
          divisionId: parsed.data.divisionId ?? null,
          paymentDeadline: parsed.data.paymentDeadline ?? null,
          coverImageUrl: sanitizeSafeUrl(parsed.data.coverImageUrl),
          reportSummary: parsed.data.reportSummary ?? null,
          createdBy: req.authUser!.id,
        })
        .returning();

      await tx.insert(documentationAlbums).values({
        title: act.title,
        description: act.description,
        category: act.category,
        activityId: act.id,
        eventDate: act.startAt.slice(0, 10),
        visibility: 'publik_anggota',
        coverUrl: act.coverImageUrl,
        createdBy: req.authUser!.id,
      });

      await tx.insert(notifications).values({
        targetRole: finalStatus === 'menunggu_persetujuan' ? 'ketua' : null,
        title: `Kegiatan Baru: ${act.title}`,
        message:
          finalStatus === 'menunggu_persetujuan'
            ? 'Proposal kegiatan baru menunggu persetujuan Ketua/Wakil Ketua.'
            : `Agenda kegiatan baru dijadwalkan di ${act.location}.`,
        type: 'kegiatan',
        referenceType: 'activities',
        referenceId: act.id,
      });

      return act;
    });

    await writeAuditLog({
      req,
      action: 'CREATE_ACTIVITY',
      entityType: 'activities',
      entityId: created.id,
      details: `Membuat kegiatan "${created.title}" dengan status ${created.status}`,
    });

    res.status(201).json({ activity: created });
  } catch (error) {
    console.error('Create activity error:', error);
    res.status(500).json({ error: 'Gagal menyimpan kegiatan.' });
  }
});

orgRouter.patch('/activities/:id', requireAuth, requirePermission('activities:write'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params['id']);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'ID kegiatan tidak valid.' });
      return;
    }

    const parsed = activitySchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Perubahan kegiatan tidak valid.' });
      return;
    }

    if (parsed.data.status) {
      if (parsed.data.status === 'selesai' && !hasPermission(req.authUser!.role, 'activities:approve')) {
        res.status(403).json({ error: 'Penyelesaian agenda hanya dapat dikonfirmasi oleh Ketua atau Wakil Ketua.' });
        return;
      }
      if (['direncanakan', 'berlangsung', 'selesai', 'dibatalkan'].includes(parsed.data.status)) {
        const existing = await db.select().from(activities).where(eq(activities.id, id)).limit(1);
        if (existing[0]?.status === 'menunggu_persetujuan' && !hasPermission(req.authUser!.role, 'activities:approve')) {
          res.status(403).json({ error: 'Persetujuan status kegiatan hanya dapat dilakukan oleh Ketua atau Wakil Ketua.' });
          return;
        }
      }
    }

    const safeCover =
      parsed.data.coverImageUrl !== undefined ? sanitizeSafeUrl(parsed.data.coverImageUrl) : undefined;

    const [updated] = await db
      .update(activities)
      .set({
        ...parsed.data,
        ...(safeCover !== undefined ? { coverImageUrl: safeCover } : {}),
        ...(parsed.data.status && hasPermission(req.authUser!.role, 'activities:approve')
          ? { approvedBy: req.authUser!.id }
          : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(activities.id, id), eq(activities.isDeleted, false)))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Kegiatan tidak ditemukan.' });
      return;
    }

    await db
      .update(documentationAlbums)
      .set({
        title: updated.title,
        description: updated.description,
        category: updated.category,
        eventDate: updated.startAt.slice(0, 10),
        ...(safeCover ? { coverUrl: safeCover } : {}),
      })
      .where(and(eq(documentationAlbums.activityId, updated.id), eq(documentationAlbums.isDeleted, false)));

    await writeAuditLog({
      req,
      action: 'UPDATE_ACTIVITY',
      entityType: 'activities',
      entityId: updated.id,
      details: `Memperbarui kegiatan "${updated.title}" (status=${updated.status})`,
    });

    res.json({ activity: updated });
  } catch (error) {
    console.error('Update activity error:', error);
    res.status(500).json({ error: 'Gagal memperbarui kegiatan.' });
  }
});

orgRouter.delete('/activities/:id', requireAuth, requirePermission('activities:write'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params['id']);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'ID kegiatan tidak valid.' });
      return;
    }

    const [deleted] = await db
      .update(activities)
      .set({ isDeleted: true, updatedAt: new Date() })
      .where(and(eq(activities.id, id), eq(activities.isDeleted, false)))
      .returning();

    if (!deleted) {
      res.status(404).json({ error: 'Kegiatan tidak ditemukan.' });
      return;
    }

    await db
      .update(documentationAlbums)
      .set({ isDeleted: true })
      .where(eq(documentationAlbums.activityId, deleted.id));

    await writeAuditLog({
      req,
      action: 'DELETE_ACTIVITY',
      entityType: 'activities',
      entityId: deleted.id,
      details: `Menghapus kegiatan "${deleted.title}"`,
    });

    res.json({ ok: true });
  } catch (error) {
    console.error('Delete activity error:', error);
    res.status(500).json({ error: 'Gagal menghapus kegiatan.' });
  }
});

const participantSchema = z.object({
  memberId: z.number().int().positive().nullable().optional(),
  guestName: z.string().trim().max(120).nullable().optional(),
  roleInActivity: z.enum(['panitia', 'peserta']).default('peserta'),
  committeeRole: z.string().trim().max(100).nullable().optional(),
  registrationStatus: z.enum(['terdaftar', 'hadir', 'izin', 'tidak_hadir']).default('terdaftar'),
});

orgRouter.post('/activities/:id/participants', requireAuth, requirePermission('activities:participate'), async (req: AuthRequest, res) => {
  try {
    const activityId = Number(req.params['id']);
    if (!Number.isInteger(activityId) || activityId <= 0) {
      res.status(400).json({ error: 'ID kegiatan tidak valid.' });
      return;
    }

    const parsed = participantSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Data peserta tidak valid.' });
      return;
    }

    const canManageCommittee = hasPermission(req.authUser!.role, 'activities:write');
    if (parsed.data.roleInActivity === 'panitia' && !canManageCommittee) {
      res.status(403).json({ error: 'Penetapan panitia hanya dapat dilakukan oleh pengurus.' });
      return;
    }

    const actRows = await db
      .select({ contributionPerPerson: activities.contributionPerPerson })
      .from(activities)
      .where(and(eq(activities.id, activityId), eq(activities.isDeleted, false)))
      .limit(1);
    if (actRows.length === 0) {
      res.status(404).json({ error: 'Kegiatan tidak ditemukan.' });
      return;
    }
    const defaultContribution = Number(actRows[0]?.contributionPerPerson ?? 0);

    const trimmedGuestName = parsed.data.guestName?.trim() || null;
    const memberIdToUse = parsed.data.memberId ?? (trimmedGuestName ? null : req.authUser!.memberId ?? null);
    const guestNameToUse = memberIdToUse ? null : trimmedGuestName || req.authUser!.displayName;

    const [created] = await db
      .insert(activityParticipants)
      .values({
        activityId,
        memberId: memberIdToUse,
        guestName: guestNameToUse,
        roleInActivity: parsed.data.roleInActivity,
        committeeRole: parsed.data.committeeRole ?? null,
        targetContribution: defaultContribution,
        registrationStatus: canManageCommittee ? parsed.data.registrationStatus : 'terdaftar',
      })
      .returning();

    res.status(201).json({ participant: created });
  } catch (error) {
    console.error('Add participant error:', error);
    res.status(500).json({ error: 'Gagal mendaftarkan peserta.' });
  }
});

orgRouter.patch('/activities/:id/participants/:pid', requireAuth, requirePermission('activities:write'), async (req: AuthRequest, res) => {
  try {
    const activityId = Number(req.params['id']);
    const pid = Number(req.params['pid']);
    const status = String(req.body?.registrationStatus || '');
    if (
      !Number.isInteger(activityId) ||
      activityId <= 0 ||
      !Number.isInteger(pid) ||
      pid <= 0 ||
      !['terdaftar', 'hadir', 'izin', 'tidak_hadir'].includes(status)
    ) {
      res.status(400).json({ error: 'Status kehadiran atau parameter peserta tidak valid.' });
      return;
    }

    const [updated] = await db
      .update(activityParticipants)
      .set({
        registrationStatus: status,
        checkedInAt: status === 'hadir' ? new Date() : null,
      })
      .where(and(eq(activityParticipants.id, pid), eq(activityParticipants.activityId, activityId)))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Peserta tidak ditemukan pada kegiatan ini.' });
      return;
    }

    res.json({ participant: updated });
  } catch (error) {
    console.error('Update participant attendance error:', error);
    res.status(500).json({ error: 'Gagal memperbarui kehadiran.' });
  }
});

orgRouter.delete('/activities/:id/participants/:pid', requireAuth, requirePermission('activities:write'), async (req, res) => {
  try {
    const activityId = Number(req.params['id']);
    const pid = Number(req.params['pid']);
    if (!Number.isInteger(activityId) || activityId <= 0 || !Number.isInteger(pid) || pid <= 0) {
      res.status(400).json({ error: 'Parameter peserta tidak valid.' });
      return;
    }

    const [deleted] = await db
      .delete(activityParticipants)
      .where(and(eq(activityParticipants.id, pid), eq(activityParticipants.activityId, activityId)))
      .returning();

    if (!deleted) {
      res.status(404).json({ error: 'Peserta tidak ditemukan pada kegiatan ini.' });
      return;
    }

    res.json({ ok: true });
  } catch (error) {
    console.error('Remove participant error:', error);
    res.status(500).json({ error: 'Gagal menghapus peserta.' });
  }
});
