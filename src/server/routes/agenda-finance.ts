import { Router } from 'express';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  activities,
  activityParticipants,
  divisions,
  documentationAlbums,
  documentationPhotos,
  members,
  notifications,
  orgSettings,
  sheetsSyncLogs,
  transactionRevisions,
  transactions,
} from '../../db/schema.ts';
import { getJakartaNowIso, getJakartaToday } from '../../shared/datetime.ts';
import { hasPermission } from '../../shared/rbac.ts';
import {
  type AuthRequest,
  optionalAuth,
  requireAuth,
  requirePermission,
  writeAuditLog,
} from '../auth-middleware.ts';
import { sanitizeSafeUrl } from '../security.ts';

export const agendaFinanceRouter = Router();

export type PaymentStatus = 'belum_bayar' | 'sebagian' | 'lunas' | 'dibatalkan';

export async function buildAgendaFinanceBundle(activityId: number) {
  const actRows = await db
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
      finalReportJson: activities.finalReportJson,
      completedAt: activities.completedAt,
      completedBy: activities.completedBy,
      sheetsSyncStatus: activities.sheetsSyncStatus,
      sheetsLastSyncedAt: activities.sheetsLastSyncedAt,
      sheetsSyncError: activities.sheetsSyncError,
      createdAt: activities.createdAt,
    })
    .from(activities)
    .leftJoin(members, eq(activities.picMemberId, members.id))
    .leftJoin(divisions, eq(activities.divisionId, divisions.id))
    .where(and(eq(activities.id, activityId), eq(activities.isDeleted, false)))
    .limit(1);

  const activity = actRows[0];
  if (!activity) return null;

  const [participantRows, txRows, revisionRows, albumRows, syncLogs] = await Promise.all([
    db
      .select({
        id: activityParticipants.id,
        activityId: activityParticipants.activityId,
        memberId: activityParticipants.memberId,
        memberName: members.fullName,
        memberCode: members.memberCode,
        memberPhoto: members.photoUrl,
        guestName: activityParticipants.guestName,
        roleInActivity: activityParticipants.roleInActivity,
        committeeRole: activityParticipants.committeeRole,
        targetContribution: activityParticipants.targetContribution,
        notes: activityParticipants.notes,
        registrationStatus: activityParticipants.registrationStatus,
        checkedInAt: activityParticipants.checkedInAt,
        createdAt: activityParticipants.createdAt,
      })
      .from(activityParticipants)
      .leftJoin(members, eq(activityParticipants.memberId, members.id))
      .where(eq(activityParticipants.activityId, activityId))
      .orderBy(activityParticipants.id),
    db
      .select()
      .from(transactions)
      .where(and(eq(transactions.activityId, activityId), eq(transactions.isDeleted, false)))
      .orderBy(desc(transactions.txDate), desc(transactions.id)),
    db
      .select()
      .from(transactionRevisions)
      .where(eq(transactionRevisions.activityId, activityId))
      .orderBy(desc(transactionRevisions.createdAt), desc(transactionRevisions.id))
      .limit(100),
    db
      .select()
      .from(documentationAlbums)
      .where(and(eq(documentationAlbums.activityId, activityId), eq(documentationAlbums.isDeleted, false)))
      .orderBy(desc(documentationAlbums.eventDate)),
    db
      .select()
      .from(sheetsSyncLogs)
      .where(eq(sheetsSyncLogs.activityId, activityId))
      .orderBy(desc(sheetsSyncLogs.createdAt))
      .limit(10),
  ]);

  const albumIds = albumRows.map((a) => a.id);
  const photosRows =
    albumIds.length > 0
      ? await db.select().from(documentationPhotos).where(inArray(documentationPhotos.albumId, albumIds))
      : [];

  const albums = albumRows.map((a) => ({
    ...a,
    photos: photosRows.filter((p) => p.albumId === a.id),
  }));

  const incomeTx = txRows.filter((t) => t.type === 'pemasukan');
  const expenseTx = txRows.filter((t) => t.type === 'pengeluaran');

  const participants = participantRows.map((p) => {
    const pTx = incomeTx.filter((t) => t.participantId === p.id);
    const confirmedPaid = pTx
      .filter((t) => t.status === 'disetujui')
      .reduce((acc, t) => acc + Number(t.amount), 0);
    const pendingPaid = pTx
      .filter((t) => t.status === 'menunggu')
      .reduce((acc, t) => acc + Number(t.amount), 0);
    const rejectedCount = pTx.filter((t) => t.status === 'ditolak').length;

    const target = p.targetContribution > 0 ? Number(p.targetContribution) : Number(activity.contributionPerPerson);

    let paymentStatus: PaymentStatus = 'belum_bayar';
    if (p.registrationStatus === 'dibatalkan') {
      paymentStatus = 'dibatalkan';
    } else if (target > 0 ? confirmedPaid >= target : confirmedPaid > 0) {
      paymentStatus = 'lunas';
    } else if (confirmedPaid > 0) {
      paymentStatus = 'sebagian';
    }

    const latestPaymentDate = pTx.find((t) => t.status !== 'ditolak')?.txDate ?? null;

    return {
      ...p,
      displayName: p.memberName || p.guestName || 'Peserta Tamu',
      targetContribution: target,
      confirmedPaid,
      pendingPaid,
      remainingToPay: Math.max(0, target - confirmedPaid),
      paymentStatus,
      latestPaymentDate,
      payments: pTx,
    };
  });

  const totalIncome = incomeTx
    .filter((t) => t.status === 'disetujui')
    .reduce((acc, t) => acc + Number(t.amount), 0);
  const pendingIncome = incomeTx
    .filter((t) => t.status === 'menunggu')
    .reduce((acc, t) => acc + Number(t.amount), 0);
  const totalExpense = expenseTx
    .filter((t) => t.status === 'disetujui')
    .reduce((acc, t) => acc + Number(t.amount), 0);
  const pendingExpense = expenseTx
    .filter((t) => t.status === 'menunggu')
    .reduce((acc, t) => acc + Number(t.amount), 0);

  const remainingBalance = totalIncome - totalExpense;
  const targetFund =
    Number(activity.budgetPlanned) > 0
      ? Number(activity.budgetPlanned)
      : participants.reduce((acc, p) => acc + p.targetContribution, 0);

  const lunasCount = participants.filter((p) => p.paymentStatus === 'lunas').length;
  const sebagianCount = participants.filter((p) => p.paymentStatus === 'sebagian').length;
  const belumBayarCount = participants.filter((p) => p.paymentStatus === 'belum_bayar').length;
  const dibatalkanCount = participants.filter((p) => p.paymentStatus === 'dibatalkan').length;
  const paidParticipantCount = lunasCount + sebagianCount;

  // Timeline series (approved income vs expense per date)
  const dateMap = new Map<string, { date: string; income: number; expense: number }>();
  for (const t of txRows) {
    if (t.status !== 'disetujui') continue;
    const prev = dateMap.get(t.txDate) ?? { date: t.txDate, income: 0, expense: 0 };
    if (t.type === 'pemasukan') prev.income += Number(t.amount);
    else prev.expense += Number(t.amount);
    dateMap.set(t.txDate, prev);
  }
  const sortedDates = Array.from(dateMap.values()).sort((a, b) => a.date.localeCompare(b.date));
  let cumIncome = 0;
  let cumExpense = 0;
  const timeline = sortedDates.map((d) => {
    cumIncome += d.income;
    cumExpense += d.expense;
    return {
      ...d,
      cumulativeIncome: cumIncome,
      cumulativeExpense: cumExpense,
    };
  });

  // Expense category breakdown (include approved + pending so statistics reflect all recorded expenses)
  const catMap = new Map<string, { approvedAmount: number; pendingAmount: number; totalAmount: number }>();
  for (const e of expenseTx) {
    if (e.status === 'ditolak') continue;
    const prev = catMap.get(e.category) ?? { approvedAmount: 0, pendingAmount: 0, totalAmount: 0 };
    const amt = Number(e.amount);
    if (e.status === 'disetujui') prev.approvedAmount += amt;
    else prev.pendingAmount += amt;
    prev.totalAmount += amt;
    catMap.set(e.category, prev);
  }
  const expenseByCategory = Array.from(catMap.entries())
    .map(([category, vals]) => ({ category, amount: vals.totalAmount, ...vals }))
    .sort((a, b) => b.amount - a.amount);

  const nowJakarta = getJakartaNowIso();
  const needsCompletionReminder = Boolean(
    activity.endAt &&
      activity.endAt < nowJakarta &&
      ['direncanakan', 'berlangsung', 'menunggu_penyelesaian_laporan'].includes(activity.status),
  );

  return {
    activity,
    participants,
    incomeTransactions: incomeTx,
    expenseTransactions: expenseTx,
    revisions: revisionRows,
    albums,
    syncLogs,
    analytics: {
      totalParticipants: participants.length,
      lunasCount,
      sebagianCount,
      belumBayarCount,
      dibatalkanCount,
      paidParticipantCount,
      lunasPercentage: participants.length > 0 ? Math.round((lunasCount / participants.length) * 100) : 0,
      totalIncome,
      pendingIncome,
      totalExpense,
      pendingExpense,
      remainingBalance,
      isDeficit: remainingBalance < 0,
      deficitAmount: remainingBalance < 0 ? Math.abs(remainingBalance) : 0,
      targetFund,
      targetProgressPct: targetFund > 0 ? Math.min(100, Math.round((totalIncome / targetFund) * 100)) : 0,
      averagePayment: paidParticipantCount > 0 ? Math.round(totalIncome / paidParticipantCount) : 0,
      paymentCount: incomeTx.filter((t) => t.status === 'disetujui').length,
      expenseCount: expenseTx.filter((t) => t.status === 'disetujui').length,
      needsCompletionReminder,
      timeline,
      expenseByCategory,
    },
  };
}

// Get full integrated agenda financial detail
agendaFinanceRouter.get(
  '/activities/:id/finance',
  optionalAuth,
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params['id']);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'ID agenda tidak valid.' });
        return;
      }

      const bundle = await buildAgendaFinanceBundle(id);
      if (!bundle) {
        res.status(404).json({ error: 'Agenda tidak ditemukan.' });
        return;
      }

      const canViewFinance = req.authUser ? hasPermission(req.authUser.role, 'finance:read') : true;
      if (!canViewFinance) {
        res.json({
          canViewFinance: false,
          activity: bundle.activity,
          participants: bundle.participants.map((p) => ({
            id: p.id,
            displayName: p.displayName,
            roleInActivity: p.roleInActivity,
            committeeRole: p.committeeRole,
            registrationStatus: p.registrationStatus,
            paymentStatus: p.paymentStatus,
            targetContribution: 0,
            confirmedPaid: 0,
            pendingPaid: 0,
            remainingToPay: 0,
            latestPaymentDate: null,
            payments: [],
          })),
          incomeTransactions: [],
          expenseTransactions: [],
          revisions: [],
          albums: bundle.albums,
          syncLogs: [],
          analytics: {
            totalParticipants: bundle.analytics.totalParticipants,
            lunasCount: bundle.analytics.lunasCount,
            sebagianCount: bundle.analytics.sebagianCount,
            belumBayarCount: bundle.analytics.belumBayarCount,
            dibatalkanCount: bundle.analytics.dibatalkanCount,
            paidParticipantCount: bundle.analytics.paidParticipantCount,
            lunasPercentage: bundle.analytics.lunasPercentage,
            totalIncome: 0,
            pendingIncome: 0,
            totalExpense: 0,
            pendingExpense: 0,
            remainingBalance: 0,
            isDeficit: false,
            deficitAmount: 0,
            targetFund: 0,
            targetProgressPct: bundle.analytics.targetProgressPct,
            averagePayment: 0,
            paymentCount: bundle.analytics.paymentCount,
            expenseCount: bundle.analytics.expenseCount,
            needsCompletionReminder: bundle.analytics.needsCompletionReminder,
            timeline: [],
            expenseByCategory: [],
          },
        });
        return;
      }

      res.json({
        canViewFinance: true,
        ...bundle,
      });
    } catch (error) {
      console.error('Get agenda finance error:', error);
      res.status(500).json({ error: 'Gagal memuat detail keuangan agenda.' });
    }
  },
);

// Add participant(s) (DB member or guest) with contribution target
const addParticipantsSchema = z.object({
  memberIds: z.array(z.number().int().positive()).optional(),
  guestName: z.string().trim().min(2).max(120).optional(),
  roleInActivity: z.enum(['peserta', 'panitia']).default('peserta'),
  committeeRole: z.string().trim().max(100).nullable().optional(),
  targetContribution: z.number().int().min(0).max(1_000_000_000).optional(),
  notes: z.string().trim().max(300).nullable().optional(),
});

agendaFinanceRouter.post(
  '/activities/:id/participants/manage',
  requireAuth,
  requirePermission('activities:participate'),
  async (req: AuthRequest, res) => {
    try {
      const activityId = Number(req.params['id']);
      if (!Number.isInteger(activityId) || activityId <= 0) {
        res.status(400).json({ error: 'ID agenda tidak valid.' });
        return;
      }

      const canManage =
        hasPermission(req.authUser!.role, 'activities:write') ||
        hasPermission(req.authUser!.role, 'finance:write');
      if (!canManage) {
        res.status(403).json({ error: 'Penambahan daftar peserta patungan hanya dapat dilakukan oleh pengurus.' });
        return;
      }

      const parsed = addParticipantsSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Data peserta tidak valid.' });
        return;
      }

      const actRows = await db
        .select()
        .from(activities)
        .where(and(eq(activities.id, activityId), eq(activities.isDeleted, false)))
        .limit(1);
      const act = actRows[0];
      if (!act) {
        res.status(404).json({ error: 'Agenda tidak ditemukan.' });
        return;
      }

      const defaultTarget =
        parsed.data.targetContribution !== undefined
          ? parsed.data.targetContribution
          : Number(act.contributionPerPerson);

      const createdRows = await db.transaction(async (tx) => {
        const existing = await tx
          .select({
            memberId: activityParticipants.memberId,
            guestName: activityParticipants.guestName,
            memberName: members.fullName,
          })
          .from(activityParticipants)
          .leftJoin(members, eq(activityParticipants.memberId, members.id))
          .where(eq(activityParticipants.activityId, activityId));
        const existingMemberIds = new Set(existing.map((e) => e.memberId).filter(Boolean));
        const existingNamesLower = new Set(
          existing
            .map((e) => (e.memberName || e.guestName || '').trim().toLowerCase())
            .filter(Boolean),
        );

        const results = [];
        if (parsed.data.memberIds && parsed.data.memberIds.length > 0) {
          for (const mid of parsed.data.memberIds) {
            if (existingMemberIds.has(mid)) continue;
            const [row] = await tx
              .insert(activityParticipants)
              .values({
                activityId,
                memberId: mid,
                roleInActivity: parsed.data.roleInActivity,
                committeeRole: parsed.data.roleInActivity === 'panitia' ? parsed.data.committeeRole || null : null,
                targetContribution: defaultTarget,
                notes: parsed.data.notes ?? null,
                registrationStatus: 'terdaftar',
              })
              .returning();
            results.push(row);
          }
        } else if (parsed.data.guestName) {
          const cleanGuestName = parsed.data.guestName.trim();
          if (existingNamesLower.has(cleanGuestName.toLowerCase())) {
            throw new Error('DUPLICATE_GUEST_NAME');
          }
          const [row] = await tx
            .insert(activityParticipants)
            .values({
              activityId,
              memberId: null,
              guestName: cleanGuestName,
              roleInActivity: parsed.data.roleInActivity,
              committeeRole: parsed.data.roleInActivity === 'panitia' ? parsed.data.committeeRole || null : null,
              targetContribution: defaultTarget,
              notes: parsed.data.notes ?? null,
              registrationStatus: 'terdaftar',
            })
            .returning();
          results.push(row);
        }

        return results;
      });

      if (createdRows.length === 0) {
        res.status(400).json({ error: 'Tidak ada peserta baru yang ditambahkan (mungkin sudah terdaftar).' });
        return;
      }

      await writeAuditLog({
        req,
        action: 'ADD_AGENDA_PARTICIPANTS',
        entityType: 'activities',
        entityId: activityId,
        details: `Menambahkan ${createdRows.length} peserta pada agenda "${act.title}"`,
      });

      res.status(201).json({ participants: createdRows });
    } catch (error) {
      if (error instanceof Error && error.message === 'DUPLICATE_GUEST_NAME') {
        res.status(400).json({ error: 'Peserta dengan nama tersebut sudah terdaftar di agenda ini.' });
        return;
      }
      console.error('Add agenda participants error:', error);
      res.status(500).json({ error: 'Gagal menambahkan peserta agenda.' });
    }
  },
);

// Update participant full info (name, role, committeeRole, targetContribution, attendance status, notes)
const editParticipantSchema = z.object({
  displayName: z.string().trim().min(2, 'Nama peserta minimal 2 karakter').max(120).optional(),
  roleInActivity: z.enum(['peserta', 'panitia']).optional(),
  committeeRole: z.string().trim().max(100).nullable().optional(),
  targetContribution: z.number().int().min(0).max(1_000_000_000).optional(),
  registrationStatus: z.enum(['terdaftar', 'hadir', 'izin', 'tidak_hadir', 'dibatalkan']).optional(),
  notes: z.string().trim().max(300).nullable().optional(),
});

agendaFinanceRouter.patch(
  '/activities/:id/participants/:pid',
  requireAuth,
  async (req: AuthRequest, res) => {
    try {
      const canManage =
        hasPermission(req.authUser!.role, 'activities:write') ||
        hasPermission(req.authUser!.role, 'finance:write');
      if (!canManage) {
        res.status(403).json({ error: 'Anda tidak memiliki izin mengubah data peserta agenda.' });
        return;
      }

      const activityId = Number(req.params['id']);
      const pid = Number(req.params['pid']);
      const parsed = editParticipantSchema.safeParse(req.body);
      if (!parsed.success || !Number.isInteger(activityId) || activityId <= 0 || !Number.isInteger(pid) || pid <= 0) {
        res.status(400).json({ error: parsed.success ? 'ID peserta tidak valid.' : (parsed.error.issues[0]?.message ?? 'Data peserta tidak valid.') });
        return;
      }

      const updated = await db.transaction(async (tx) => {
        const allParticipants = await tx
          .select({
            id: activityParticipants.id,
            memberId: activityParticipants.memberId,
            guestName: activityParticipants.guestName,
            memberName: members.fullName,
            roleInActivity: activityParticipants.roleInActivity,
          })
          .from(activityParticipants)
          .leftJoin(members, eq(activityParticipants.memberId, members.id))
          .where(eq(activityParticipants.activityId, activityId));

        const targetRow = allParticipants.find((p) => p.id === pid);
        if (!targetRow) throw new Error('PARTICIPANT_NOT_FOUND');

        const cleanName = parsed.data.displayName?.trim();
        if (cleanName) {
          const duplicateOther = allParticipants.some(
            (p) =>
              p.id !== pid &&
              (p.memberName || p.guestName || '').trim().toLowerCase() === cleanName.toLowerCase(),
          );
          if (duplicateOther) {
            throw new Error('DUPLICATE_PARTICIPANT_NAME');
          }

          if (targetRow.memberId) {
            await tx
              .update(members)
              .set({ fullName: cleanName, updatedAt: new Date() })
              .where(eq(members.id, targetRow.memberId));
          }

          await tx
            .update(transactions)
            .set({ sourceOrTarget: cleanName, updatedAt: new Date() })
            .where(
              and(
                eq(transactions.activityId, activityId),
                eq(transactions.participantId, pid),
                eq(transactions.type, 'pemasukan'),
                eq(transactions.isDeleted, false),
              ),
            );
        }

        const nextRole = parsed.data.roleInActivity ?? targetRow.roleInActivity;
        const [row] = await tx
          .update(activityParticipants)
          .set({
            ...(cleanName && !targetRow.memberId ? { guestName: cleanName } : {}),
            ...(parsed.data.roleInActivity !== undefined ? { roleInActivity: parsed.data.roleInActivity } : {}),
            ...(parsed.data.committeeRole !== undefined
              ? { committeeRole: nextRole === 'panitia' ? parsed.data.committeeRole || null : null }
              : parsed.data.roleInActivity === 'peserta'
                ? { committeeRole: null }
                : {}),
            ...(parsed.data.targetContribution !== undefined
              ? { targetContribution: parsed.data.targetContribution }
              : {}),
            ...(parsed.data.registrationStatus !== undefined
              ? {
                  registrationStatus: parsed.data.registrationStatus,
                  ...(parsed.data.registrationStatus === 'hadir' ? { checkedInAt: new Date() } : {}),
                }
              : {}),
            ...(parsed.data.notes !== undefined ? { notes: parsed.data.notes } : {}),
          })
          .where(and(eq(activityParticipants.id, pid), eq(activityParticipants.activityId, activityId)))
          .returning();

        return row;
      });

      await writeAuditLog({
        req,
        action: 'UPDATE_AGENDA_PARTICIPANT',
        entityType: 'activity_participants',
        entityId: pid,
        details: `Memperbarui data peserta #${pid} pada agenda #${activityId}`,
      });

      res.json({ participant: updated });
    } catch (error) {
      if (error instanceof Error) {
        if (error.message === 'PARTICIPANT_NOT_FOUND') {
          res.status(404).json({ error: 'Peserta tidak ditemukan.' });
          return;
        }
        if (error.message === 'DUPLICATE_PARTICIPANT_NAME') {
          res.status(400).json({ error: 'Nama peserta tersebut sudah ada di daftar agenda ini.' });
          return;
        }
      }
      console.error('Update agenda participant error:', error);
      res.status(500).json({ error: 'Gagal memperbarui data peserta.' });
    }
  },
);

// Remove participant from agenda and soft-delete any attached income transactions
agendaFinanceRouter.delete(
  '/activities/:id/participants/:pid',
  requireAuth,
  async (req: AuthRequest, res) => {
    try {
      const canManage =
        hasPermission(req.authUser!.role, 'activities:write') ||
        hasPermission(req.authUser!.role, 'finance:write');
      if (!canManage) {
        res.status(403).json({ error: 'Anda tidak memiliki izin menghapus peserta agenda.' });
        return;
      }

      const activityId = Number(req.params['id']);
      const pid = Number(req.params['pid']);
      if (!Number.isInteger(activityId) || activityId <= 0 || !Number.isInteger(pid) || pid <= 0) {
        res.status(400).json({ error: 'ID peserta atau agenda tidak valid.' });
        return;
      }

      const deletedInfo = await db.transaction(async (tx) => {
        const actRows = await tx
          .select()
          .from(activities)
          .where(and(eq(activities.id, activityId), eq(activities.isDeleted, false)))
          .limit(1);
        const act = actRows[0];
        if (!act) throw new Error('AGENDA_NOT_FOUND');
        if (act.status === 'selesai' && !hasPermission(req.authUser!.role, 'finance:correct')) {
          throw new Error('AGENDA_LOCKED');
        }

        const partRows = await tx
          .select({
            id: activityParticipants.id,
            guestName: activityParticipants.guestName,
            memberName: members.fullName,
          })
          .from(activityParticipants)
          .leftJoin(members, eq(activityParticipants.memberId, members.id))
          .where(and(eq(activityParticipants.id, pid), eq(activityParticipants.activityId, activityId)))
          .limit(1);
        const participant = partRows[0];
        if (!participant) throw new Error('PARTICIPANT_NOT_FOUND');

        const attachedTx = await tx
          .select()
          .from(transactions)
          .where(
            and(
              eq(transactions.activityId, activityId),
              eq(transactions.participantId, pid),
              eq(transactions.isDeleted, false),
            ),
          );

        for (const t of attachedTx) {
          await tx
            .update(transactions)
            .set({ isDeleted: true, updatedAt: new Date() })
            .where(eq(transactions.id, t.id));

          await tx.insert(transactionRevisions).values({
            transactionId: t.id,
            activityId,
            actionType: 'delete',
            previousAmount: Number(t.amount),
            newAmount: 0,
            previousDate: t.txDate,
            newDate: t.txDate,
            previousStatus: t.status,
            newStatus: 'ditolak',
            reason: `Peserta "${participant.memberName || participant.guestName || 'Peserta'}" dihapus dari agenda`,
            changedBy: req.authUser!.id,
            changedByName: req.authUser!.displayName,
          });
        }

        await tx
          .delete(activityParticipants)
          .where(and(eq(activityParticipants.id, pid), eq(activityParticipants.activityId, activityId)));

        if (attachedTx.length > 0) {
          await tx
            .update(activities)
            .set({ sheetsSyncStatus: 'belum_disinkronkan', updatedAt: new Date() })
            .where(eq(activities.id, activityId));
        }

        return {
          name: participant.memberName || participant.guestName || `#${pid}`,
          deletedPayments: attachedTx.length,
        };
      });

      await writeAuditLog({
        req,
        action: 'DELETE_AGENDA_PARTICIPANT',
        entityType: 'activity_participants',
        entityId: pid,
        details: `Menghapus peserta "${deletedInfo.name}" dari agenda #${activityId} (${deletedInfo.deletedPayments} pencatatan pembayaran ikut dihapus)`,
      });

      res.json({ ok: true, deletedPayments: deletedInfo.deletedPayments });
    } catch (error) {
      if (error instanceof Error) {
        if (error.message === 'AGENDA_NOT_FOUND') {
          res.status(404).json({ error: 'Agenda tidak ditemukan.' });
          return;
        }
        if (error.message === 'AGENDA_LOCKED') {
          res.status(403).json({ error: 'Agenda sudah selesai. Hanya peran berwenang yang dapat menghapus peserta.' });
          return;
        }
        if (error.message === 'PARTICIPANT_NOT_FOUND') {
          res.status(404).json({ error: 'Peserta tidak ditemukan.' });
          return;
        }
      }
      console.error('Delete agenda participant error:', error);
      res.status(500).json({ error: 'Gagal menghapus peserta agenda.' });
    }
  },
);

// Update participant target contribution or cancel status (legacy compatibility)
const updateParticipantSchema = z.object({
  targetContribution: z.number().int().min(0).max(1_000_000_000).optional(),
  registrationStatus: z.enum(['terdaftar', 'hadir', 'izin', 'tidak_hadir', 'dibatalkan']).optional(),
  notes: z.string().trim().max(300).nullable().optional(),
});

agendaFinanceRouter.patch(
  '/activities/:id/participants/:pid/contribution',
  requireAuth,
  requirePermission('finance:write'),
  async (req: AuthRequest, res) => {
    try {
      const activityId = Number(req.params['id']);
      const pid = Number(req.params['pid']);
      const parsed = updateParticipantSchema.safeParse(req.body);
      if (!parsed.success || !Number.isInteger(activityId) || activityId <= 0 || !Number.isInteger(pid) || pid <= 0) {
        res.status(400).json({ error: 'Data pembaruan peserta tidak valid.' });
        return;
      }

      const [updated] = await db
        .update(activityParticipants)
        .set({
          ...(parsed.data.targetContribution !== undefined
            ? { targetContribution: parsed.data.targetContribution }
            : {}),
          ...(parsed.data.registrationStatus !== undefined
            ? { registrationStatus: parsed.data.registrationStatus }
            : {}),
          ...(parsed.data.notes !== undefined ? { notes: parsed.data.notes } : {}),
        })
        .where(and(eq(activityParticipants.id, pid), eq(activityParticipants.activityId, activityId)))
        .returning();

      if (!updated) {
        res.status(404).json({ error: 'Peserta tidak ditemukan.' });
        return;
      }

      await writeAuditLog({
        req,
        action: 'UPDATE_PARTICIPANT_CONTRIBUTION',
        entityType: 'activity_participants',
        entityId: pid,
        details: `Memperbarui target/status peserta #${pid} pada agenda #${activityId}`,
      });

      res.json({ participant: updated });
    } catch (error) {
      console.error('Update participant contribution error:', error);
      res.status(500).json({ error: 'Gagal memperbarui data peserta.' });
    }
  },
);

// Record participant contribution payment (creates single source-of-truth transaction)
const recordPaymentSchema = z.object({
  participantId: z.number().int().positive(),
  amount: z.number().int().positive('Nominal pembayaran harus lebih dari 0').max(1_000_000_000),
  txDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal YYYY-MM-DD')
    .optional(),
  paymentMethod: z.enum(['Tunai', 'Transfer Bank', 'QRIS', 'E-Wallet']).default('Tunai'),
  description: z.string().trim().max(400).optional(),
  receiptUrl: z.string().trim().max(500).nullable().optional(),
  autoApprove: z.boolean().optional(),
  idempotencyKey: z.string().trim().min(8).max(120).optional(),
});

agendaFinanceRouter.post(
  '/activities/:id/payments',
  requireAuth,
  requirePermission('finance:write'),
  async (req: AuthRequest, res) => {
    try {
      const activityId = Number(req.params['id']);
      if (!Number.isInteger(activityId) || activityId <= 0) {
        res.status(400).json({ error: 'ID agenda tidak valid.' });
        return;
      }

      const parsed = recordPaymentSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Data pembayaran tidak valid.' });
        return;
      }

      const effectiveDate = parsed.data.txDate || getJakartaToday();
      const canApprove = hasPermission(req.authUser!.role, 'finance:approve');
      const shouldApprove = Boolean(canApprove && (parsed.data.autoApprove ?? true));

      const result = await db.transaction(async (tx) => {
        if (parsed.data.idempotencyKey) {
          const dup = await tx
            .select()
            .from(transactions)
            .where(eq(transactions.idempotencyKey, parsed.data.idempotencyKey))
            .limit(1);
          if (dup.length > 0) {
            return { transaction: dup[0], deduplicated: true };
          }
        }

        const actRows = await tx
          .select()
          .from(activities)
          .where(and(eq(activities.id, activityId), eq(activities.isDeleted, false)))
          .limit(1);
        const act = actRows[0];
        if (!act) throw new Error('AGENDA_NOT_FOUND');

        if (act.status === 'dibatalkan') {
          throw new Error('AGENDA_CANCELLED');
        }
        if (act.status === 'selesai' && !hasPermission(req.authUser!.role, 'finance:correct')) {
          throw new Error('AGENDA_LOCKED');
        }

        const partRows = await tx
          .select({
            id: activityParticipants.id,
            guestName: activityParticipants.guestName,
            memberName: members.fullName,
          })
          .from(activityParticipants)
          .leftJoin(members, eq(activityParticipants.memberId, members.id))
          .where(and(eq(activityParticipants.id, parsed.data.participantId), eq(activityParticipants.activityId, activityId)))
          .limit(1);

        const participant = partRows[0];
        if (!participant) throw new Error('PARTICIPANT_NOT_FOUND');

        const participantName = participant.memberName || participant.guestName || 'Peserta';
        const [countRow] = await tx.select({ count: sql<number>`count(*)::int` }).from(transactions);
        const nextNum = String((countRow?.count ?? 0) + 1).padStart(3, '0');
        const txCode = `PAT-${effectiveDate.slice(0, 4)}-${nextNum}-${Math.floor(10 + Math.random() * 89)}`;

        const [created] = await tx
          .insert(transactions)
          .values({
            txCode,
            type: 'pemasukan',
            category: `Agenda: ${act.title}`,
            sourceOrTarget: participantName,
            txDate: effectiveDate,
            amount: parsed.data.amount,
            description:
              parsed.data.description?.trim() ||
              `Patungan ${participantName} untuk agenda ${act.title} (${parsed.data.paymentMethod})`,
            activityId,
            participantId: participant.id,
            paymentMethod: parsed.data.paymentMethod,
            picName: req.authUser!.displayName,
            receiptUrl: sanitizeSafeUrl(parsed.data.receiptUrl),
            status: shouldApprove ? 'disetujui' : 'menunggu',
            idempotencyKey: parsed.data.idempotencyKey ?? null,
            isLocked: act.status === 'selesai',
            sheetsSyncStatus: 'belum_disinkronkan',
            createdBy: req.authUser!.id,
            approvedBy: shouldApprove ? req.authUser!.id : null,
            approvedAt: shouldApprove ? new Date() : null,
          })
          .returning();

        await tx.insert(transactionRevisions).values({
          transactionId: created.id,
          activityId,
          actionType: 'create',
          previousAmount: null,
          newAmount: created.amount,
          previousDate: null,
          newDate: created.txDate,
          previousStatus: null,
          newStatus: created.status,
          reason: `Pencatatan pembayaran patungan ${participantName} (${parsed.data.paymentMethod})`,
          changedBy: req.authUser!.id,
          changedByName: req.authUser!.displayName,
        });

        await tx
          .update(activities)
          .set({ sheetsSyncStatus: 'belum_disinkronkan', updatedAt: new Date() })
          .where(eq(activities.id, activityId));

        if (!shouldApprove) {
          await tx.insert(notifications).values({
            targetRole: 'ketua',
            title: `Pembayaran Patungan Menunggu: ${act.title}`,
            message: `${participantName} membayar Rp${created.amount.toLocaleString('id-ID')} dan menunggu konfirmasi.`,
            type: 'keuangan',
            referenceType: 'activities',
            referenceId: activityId,
          });
        }

        return { transaction: created, deduplicated: false };
      });

      if (!result.deduplicated) {
        await writeAuditLog({
          req,
          action: 'RECORD_AGENDA_PAYMENT',
          entityType: 'transactions',
          entityId: result.transaction.id,
          details: `Mencatat pembayaran patungan ${result.transaction.txCode} (${result.transaction.sourceOrTarget}) Rp${result.transaction.amount} untuk agenda #${activityId}`,
        });
      }

      res.status(result.deduplicated ? 200 : 201).json(result);
    } catch (error) {
      if (error instanceof Error) {
        if (error.message === 'AGENDA_NOT_FOUND') {
          res.status(404).json({ error: 'Agenda tidak ditemukan.' });
          return;
        }
        if (error.message === 'PARTICIPANT_NOT_FOUND') {
          res.status(404).json({ error: 'Peserta tidak terdaftar pada agenda ini.' });
          return;
        }
        if (error.message === 'AGENDA_CANCELLED') {
          res.status(400).json({ error: 'Agenda telah dibatalkan. Tidak dapat mencatat pembayaran baru.' });
          return;
        }
        if (error.message === 'AGENDA_LOCKED') {
          res.status(403).json({ error: 'Agenda sudah selesai. Hanya peran berwenang yang dapat menambah/mengoreksi transaksi.' });
          return;
        }
      }
      console.error('Record agenda payment error:', error);
      res.status(500).json({ error: 'Gagal mencatat pembayaran peserta.' });
    }
  },
);

// Record agenda expense (creates single source-of-truth pengeluaran in Uang Kas)
const recordExpenseSchema = z.object({
  itemName: z.string().trim().min(2, 'Nama barang/keperluan minimal 2 karakter').max(160),
  category: z.string().trim().min(2).max(80),
  amount: z.number().int().positive('Nominal pengeluaran harus lebih dari 0').max(1_000_000_000),
  txDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal YYYY-MM-DD')
    .optional(),
  picName: z.string().trim().min(2, 'Nama penanggung jawab wajib diisi').max(120),
  paymentMethod: z.enum(['Tunai', 'Transfer Bank', 'QRIS', 'E-Wallet']).default('Tunai'),
  description: z.string().trim().min(3, 'Keterangan pengeluaran wajib diisi').max(500),
  receiptUrl: z.string().trim().max(500).nullable().optional(),
  autoApprove: z.boolean().optional(),
  idempotencyKey: z.string().trim().min(8).max(120).optional(),
});

agendaFinanceRouter.post(
  '/activities/:id/expenses',
  requireAuth,
  requirePermission('finance:write'),
  async (req: AuthRequest, res) => {
    try {
      const activityId = Number(req.params['id']);
      if (!Number.isInteger(activityId) || activityId <= 0) {
        res.status(400).json({ error: 'ID agenda tidak valid.' });
        return;
      }

      const parsed = recordExpenseSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Data pengeluaran tidak valid.' });
        return;
      }

      const effectiveDate = parsed.data.txDate || getJakartaToday();
      const canApprove = hasPermission(req.authUser!.role, 'finance:approve');
      const shouldApprove = Boolean(canApprove && (parsed.data.autoApprove ?? true));

      const result = await db.transaction(async (tx) => {
        if (parsed.data.idempotencyKey) {
          const dup = await tx
            .select()
            .from(transactions)
            .where(eq(transactions.idempotencyKey, parsed.data.idempotencyKey))
            .limit(1);
          if (dup.length > 0) {
            return { transaction: dup[0], agendaDeficitWarning: false, deduplicated: true };
          }
        }

        const actRows = await tx
          .select()
          .from(activities)
          .where(and(eq(activities.id, activityId), eq(activities.isDeleted, false)))
          .limit(1);
        const act = actRows[0];
        if (!act) throw new Error('AGENDA_NOT_FOUND');

        if (act.status === 'dibatalkan') {
          throw new Error('AGENDA_CANCELLED');
        }
        if (act.status === 'selesai' && !hasPermission(req.authUser!.role, 'finance:correct')) {
          throw new Error('AGENDA_LOCKED');
        }

        const [orgAgg] = await tx
          .select({
            balance: sql<number>`coalesce(sum(case when type = 'pemasukan' and status = 'disetujui' and is_deleted = false then amount when type = 'pengeluaran' and status = 'disetujui' and is_deleted = false then -amount else 0 end), 0)::bigint`,
          })
          .from(transactions);
        const orgDeficitWarning = Number(orgAgg?.balance ?? 0) < parsed.data.amount;

        const [agendaAgg] = await tx
          .select({
            agendaBalance: sql<number>`coalesce(sum(case when type = 'pemasukan' and status = 'disetujui' and is_deleted = false then amount when type = 'pengeluaran' and status = 'disetujui' and is_deleted = false then -amount else 0 end), 0)::bigint`,
          })
          .from(transactions)
          .where(eq(transactions.activityId, activityId));

        const projectedAgendaBalance = Number(agendaAgg?.agendaBalance ?? 0) - parsed.data.amount;
        const agendaDeficitWarning = projectedAgendaBalance < 0;

        const [countRow] = await tx.select({ count: sql<number>`count(*)::int` }).from(transactions);
        const nextNum = String((countRow?.count ?? 0) + 1).padStart(3, '0');
        const txCode = `OUT-${effectiveDate.slice(0, 4)}-${nextNum}-${Math.floor(10 + Math.random() * 89)}`;

        const [created] = await tx
          .insert(transactions)
          .values({
            txCode,
            type: 'pengeluaran',
            category: parsed.data.category,
            sourceOrTarget: parsed.data.itemName,
            txDate: effectiveDate,
            amount: parsed.data.amount,
            description: parsed.data.description,
            activityId,
            participantId: null,
            paymentMethod: parsed.data.paymentMethod,
            picName: parsed.data.picName,
            receiptUrl: sanitizeSafeUrl(parsed.data.receiptUrl),
            status: shouldApprove ? 'disetujui' : 'menunggu',
            idempotencyKey: parsed.data.idempotencyKey ?? null,
            isLocked: act.status === 'selesai',
            sheetsSyncStatus: 'belum_disinkronkan',
            createdBy: req.authUser!.id,
            approvedBy: shouldApprove ? req.authUser!.id : null,
            approvedAt: shouldApprove ? new Date() : null,
          })
          .returning();

        await tx.insert(transactionRevisions).values({
          transactionId: created.id,
          activityId,
          actionType: 'create',
          previousAmount: null,
          newAmount: created.amount,
          previousDate: null,
          newDate: created.txDate,
          previousStatus: null,
          newStatus: created.status,
          reason: `Pencatatan pengeluaran "${created.sourceOrTarget}" oleh ${parsed.data.picName}`,
          changedBy: req.authUser!.id,
          changedByName: req.authUser!.displayName,
        });

        await tx
          .update(activities)
          .set({ sheetsSyncStatus: 'belum_disinkronkan', updatedAt: new Date() })
          .where(eq(activities.id, activityId));

        if (!shouldApprove) {
          await tx.insert(notifications).values({
            targetRole: 'ketua',
            title: `Pengeluaran Agenda Menunggu: ${act.title}`,
            message: `${parsed.data.itemName} (Rp${created.amount.toLocaleString('id-ID')}) menunggu persetujuan.`,
            type: 'keuangan',
            referenceType: 'activities',
            referenceId: activityId,
          });
        }

        return { transaction: created, agendaDeficitWarning, orgDeficitWarning, deduplicated: false };
      });

      if (!result.deduplicated) {
        await writeAuditLog({
          req,
          action: 'RECORD_AGENDA_EXPENSE',
          entityType: 'transactions',
          entityId: result.transaction.id,
          details: `Mencatat pengeluaran ${result.transaction.txCode} (${result.transaction.sourceOrTarget}) Rp${result.transaction.amount} untuk agenda #${activityId}`,
        });
      }

      res.status(result.deduplicated ? 200 : 201).json(result);
    } catch (error) {
      if (error instanceof Error) {
        if (error.message === 'AGENDA_NOT_FOUND') {
          res.status(404).json({ error: 'Agenda tidak ditemukan.' });
          return;
        }
        if (error.message === 'AGENDA_CANCELLED') {
          res.status(400).json({ error: 'Agenda telah dibatalkan. Tidak dapat mencatat pengeluaran baru.' });
          return;
        }
        if (error.message === 'AGENDA_LOCKED') {
          res.status(403).json({ error: 'Agenda sudah selesai. Hanya peran berwenang yang dapat menambah/mengoreksi pengeluaran.' });
          return;
        }
        if (error.message === 'INSUFFICIENT_ORG_BALANCE') {
          res.status(400).json({ error: 'Saldo kas organisasi tidak mencukupi untuk pengeluaran ini.' });
          return;
        }
      }
      console.error('Record agenda expense error:', error);
      res.status(500).json({ error: 'Gagal mencatat pengeluaran agenda.' });
    }
  },
);

// Edit / Correct / Cancel a transaction with mandatory reason & revision audit trail
const correctTxSchema = z.object({
  amount: z.number().int().positive('Nominal harus lebih dari 0').max(1_000_000_000).optional(),
  txDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal YYYY-MM-DD')
    .optional(),
  category: z.string().trim().min(2).max(80).optional(),
  sourceOrTarget: z.string().trim().min(2).max(160).optional(),
  paymentMethod: z.enum(['Tunai', 'Transfer Bank', 'QRIS', 'E-Wallet']).optional(),
  picName: z.string().trim().max(120).nullable().optional(),
  description: z.string().trim().min(3).max(500).optional(),
  receiptUrl: z.string().trim().max(500).nullable().optional(),
  cancel: z.boolean().optional(),
  reason: z.string().trim().min(2, 'Alasan koreksi minimal 2 karakter').max(300).optional().default('Perbaikan pencatatan transaksi'),
});

agendaFinanceRouter.patch(
  '/transactions/:id/correct',
  requireAuth,
  requirePermission('finance:correct'),
  async (req: AuthRequest, res) => {
    try {
      const txId = Number(req.params['id']);
      if (!Number.isInteger(txId) || txId <= 0) {
        res.status(400).json({ error: 'ID transaksi tidak valid.' });
        return;
      }

      const parsed = correctTxSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Data koreksi transaksi tidak valid.' });
        return;
      }

      const updated = await db.transaction(async (tx) => {
        const rows = await tx
          .select()
          .from(transactions)
          .where(and(eq(transactions.id, txId), eq(transactions.isDeleted, false)))
          .limit(1);
        const current = rows[0];
        if (!current) throw new Error('NOT_FOUND');

        const nextAmount = parsed.data.amount ?? Number(current.amount);
        const nextDate = parsed.data.txDate ?? current.txDate;
        const nextStatus = parsed.data.cancel ? 'ditolak' : current.status;
        const nextSafeReceipt =
          parsed.data.receiptUrl !== undefined ? sanitizeSafeUrl(parsed.data.receiptUrl) : current.receiptUrl;

        // If increasing an approved expense, verify overall org balance remains non-negative
        if (
          !parsed.data.cancel &&
          current.type === 'pengeluaran' &&
          current.status === 'disetujui' &&
          nextAmount > Number(current.amount)
        ) {
          const delta = nextAmount - Number(current.amount);
          const [agg] = await tx
            .select({
              balance: sql<number>`coalesce(sum(case when type = 'pemasukan' and status = 'disetujui' and is_deleted = false then amount when type = 'pengeluaran' and status = 'disetujui' and is_deleted = false then -amount else 0 end), 0)::bigint`,
            })
            .from(transactions);
          if (Number(agg?.balance ?? 0) < delta) {
            throw new Error('INSUFFICIENT_ORG_BALANCE');
          }
        }

        const [row] = await tx
          .update(transactions)
          .set({
            amount: nextAmount,
            txDate: nextDate,
            category: parsed.data.category ?? current.category,
            sourceOrTarget: parsed.data.sourceOrTarget ?? current.sourceOrTarget,
            paymentMethod: parsed.data.paymentMethod ?? current.paymentMethod,
            picName: parsed.data.picName !== undefined ? parsed.data.picName : current.picName,
            description: parsed.data.description ?? current.description,
            receiptUrl: nextSafeReceipt,
            status: nextStatus,
            rejectionReason: parsed.data.cancel ? parsed.data.reason : current.rejectionReason,
            sheetsSyncStatus: 'belum_disinkronkan',
            updatedAt: new Date(),
          })
          .where(eq(transactions.id, txId))
          .returning();

        await tx.insert(transactionRevisions).values({
          transactionId: row.id,
          activityId: row.activityId,
          actionType: parsed.data.cancel ? 'cancel' : current.isLocked ? 'correction' : 'edit',
          previousAmount: Number(current.amount),
          newAmount: Number(row.amount),
          previousDate: current.txDate,
          newDate: row.txDate,
          previousStatus: current.status,
          newStatus: row.status,
          reason: parsed.data.reason,
          changedBy: req.authUser!.id,
          changedByName: req.authUser!.displayName,
        });

        if (row.activityId) {
          await tx
            .update(activities)
            .set({ sheetsSyncStatus: 'belum_disinkronkan', updatedAt: new Date() })
            .where(eq(activities.id, row.activityId));
        }

        return row;
      });

      await writeAuditLog({
        req,
        action: parsed.data.cancel ? 'CANCEL_TRANSACTION' : 'CORRECT_TRANSACTION',
        entityType: 'transactions',
        entityId: updated.id,
        details: `Koreksi transaksi ${updated.txCode}: Rp${updated.amount} (${updated.txDate}) - Alasan: ${parsed.data.reason}`,
      });

      res.json({ transaction: updated });
    } catch (error) {
      if (error instanceof Error) {
        if (error.message === 'NOT_FOUND') {
          res.status(404).json({ error: 'Transaksi tidak ditemukan.' });
          return;
        }
        if (error.message === 'INSUFFICIENT_ORG_BALANCE') {
          res.status(400).json({ error: 'Saldo kas organisasi tidak mencukupi untuk penambahan nominal pengeluaran.' });
          return;
        }
      }
      console.error('Correct transaction error:', error);
      res.status(500).json({ error: 'Gagal menyimpan koreksi transaksi.' });
    }
  },
);

// Complete Agenda: lock transactions, store final financial snapshot, change status to 'selesai'
const completeAgendaSchema = z.object({
  reportSummary: z.string().trim().max(3000).optional(),
});

agendaFinanceRouter.post(
  '/activities/:id/complete',
  requireAuth,
  requirePermission('activities:approve'),
  async (req: AuthRequest, res) => {
    try {
      const activityId = Number(req.params['id']);
      if (!Number.isInteger(activityId) || activityId <= 0) {
        res.status(400).json({ error: 'ID agenda tidak valid.' });
        return;
      }

      const parsed = completeAgendaSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({ error: 'Format ringkasan penyelesaian tidak valid.' });
        return;
      }

      const bundle = await buildAgendaFinanceBundle(activityId);
      if (!bundle) {
        res.status(404).json({ error: 'Agenda tidak ditemukan.' });
        return;
      }

      const finalSnapshot = {
        completedAt: new Date().toISOString(),
        completedBy: req.authUser!.displayName,
        totalParticipants: bundle.analytics.totalParticipants,
        lunasCount: bundle.analytics.lunasCount,
        sebagianCount: bundle.analytics.sebagianCount,
        belumBayarCount: bundle.analytics.belumBayarCount,
        totalIncome: bundle.analytics.totalIncome,
        totalExpense: bundle.analytics.totalExpense,
        remainingBalance: bundle.analytics.remainingBalance,
        targetFund: bundle.analytics.targetFund,
        targetProgressPct: bundle.analytics.targetProgressPct,
      };

      const updated = await db.transaction(async (tx) => {
        const [act] = await tx
          .update(activities)
          .set({
            status: 'selesai',
            reportSummary: parsed.data.reportSummary?.trim() || bundle.activity.reportSummary || null,
            finalReportJson: JSON.stringify(finalSnapshot),
            completedAt: new Date(),
            completedBy: req.authUser!.id,
            sheetsSyncStatus: 'belum_disinkronkan',
            updatedAt: new Date(),
          })
          .where(eq(activities.id, activityId))
          .returning();

        await tx
          .update(transactions)
          .set({ isLocked: true, updatedAt: new Date() })
          .where(and(eq(transactions.activityId, activityId), eq(transactions.isDeleted, false)));

        await tx.insert(notifications).values({
          targetRole: null,
          title: `Agenda Selesai: ${act.title}`,
          message: `Laporan keuangan akhir telah dikunci. Pemasukan Rp${finalSnapshot.totalIncome.toLocaleString('id-ID')}, Pengeluaran Rp${finalSnapshot.totalExpense.toLocaleString('id-ID')}, Sisa Dana Rp${finalSnapshot.remainingBalance.toLocaleString('id-ID')}.`,
          type: 'kegiatan',
          referenceType: 'activities',
          referenceId: activityId,
        });

        return act;
      });

      await writeAuditLog({
        req,
        action: 'COMPLETE_AGENDA',
        entityType: 'activities',
        entityId: activityId,
        details: `Menyelesaikan agenda "${updated.title}" dan mengunci transaksi (Sisa Dana Rp${finalSnapshot.remainingBalance})`,
      });

      res.json({ activity: updated, finalSnapshot });
    } catch (error) {
      console.error('Complete agenda error:', error);
      res.status(500).json({ error: 'Gagal menyelesaikan agenda.' });
    }
  },
);

// ==================== GOOGLE SHEETS SYNC ORCHESTRATION ====================
agendaFinanceRouter.get(
  '/sheets/status',
  requireAuth,
  requirePermission('finance:read'),
  async (_req, res) => {
    try {
      const [settingsRows, logs] = await Promise.all([
        db.select().from(orgSettings).limit(1),
        db.select().from(sheetsSyncLogs).orderBy(desc(sheetsSyncLogs.createdAt)).limit(15),
      ]);
      const settings = settingsRows[0];
      res.json({
        spreadsheetId: settings?.sheetsSpreadsheetId ?? null,
        spreadsheetUrl: settings?.sheetsSpreadsheetUrl ?? null,
        lastSyncedAt: settings?.sheetsLastSyncedAt ?? null,
        lastSyncError: settings?.sheetsLastSyncError ?? null,
        logs,
      });
    } catch (error) {
      console.error('Get sheets status error:', error);
      res.status(500).json({ error: 'Gagal memuat status sinkronisasi Google Sheets.' });
    }
  },
);

agendaFinanceRouter.get(
  '/sheets/sync-bundle',
  requireAuth,
  requirePermission('finance:read'),
  async (req, res) => {
    try {
      const targetActivityId = req.query['activityId'] ? Number(req.query['activityId']) : null;
      const [settingsRows, allTxRows, actRows] = await Promise.all([
        db.select().from(orgSettings).limit(1),
        db
          .select({
            id: transactions.id,
            txCode: transactions.txCode,
            type: transactions.type,
            category: transactions.category,
            sourceOrTarget: transactions.sourceOrTarget,
            txDate: transactions.txDate,
            amount: transactions.amount,
            description: transactions.description,
            activityId: transactions.activityId,
            activityTitle: activities.title,
            participantId: transactions.participantId,
            paymentMethod: transactions.paymentMethod,
            picName: transactions.picName,
            status: transactions.status,
            isLocked: transactions.isLocked,
          })
          .from(transactions)
          .leftJoin(activities, eq(transactions.activityId, activities.id))
          .where(eq(transactions.isDeleted, false))
          .orderBy(desc(transactions.txDate), desc(transactions.id)),
        db
          .select({ id: activities.id })
          .from(activities)
          .where(
            targetActivityId && Number.isInteger(targetActivityId)
              ? and(eq(activities.id, targetActivityId), eq(activities.isDeleted, false))
              : eq(activities.isDeleted, false),
          )
          .orderBy(desc(activities.startAt)),
      ]);

      const agendas = [];
      for (const a of actRows) {
        const bundle = await buildAgendaFinanceBundle(a.id);
        if (bundle) agendas.push(bundle);
      }

      const approvedTx = allTxRows.filter((t) => t.status === 'disetujui');
      const totalIncome = approvedTx
        .filter((t) => t.type === 'pemasukan')
        .reduce((acc, t) => acc + Number(t.amount), 0);
      const totalExpense = approvedTx
        .filter((t) => t.type === 'pengeluaran')
        .reduce((acc, t) => acc + Number(t.amount), 0);

      res.json({
        orgSettings: settingsRows[0] ?? null,
        kasSummary: {
          balance: totalIncome - totalExpense,
          totalIncome,
          totalExpense,
          pendingCount: allTxRows.filter((t) => t.status === 'menunggu').length,
        },
        allTransactions: allTxRows,
        agendas,
      });
    } catch (error) {
      console.error('Get sheets sync bundle error:', error);
      res.status(500).json({ error: 'Gagal menyiapkan data sinkronisasi Google Sheets.' });
    }
  },
);

const sheetsConfigSchema = z.object({
  spreadsheetId: z.string().trim().min(10).max(200),
  spreadsheetUrl: z
    .string()
    .trim()
    .url()
    .max(500)
    .refine((val) => val.startsWith('https://docs.google.com/'), {
      message: 'URL spreadsheet harus berasal dari Google Docs/Sheets.',
    }),
});

agendaFinanceRouter.patch(
  '/sheets/config',
  requireAuth,
  requirePermission('finance:write'),
  async (req: AuthRequest, res) => {
    try {
      const parsed = sheetsConfigSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Data konfigurasi spreadsheet tidak valid.' });
        return;
      }

      const safeUrl = sanitizeSafeUrl(parsed.data.spreadsheetUrl);
      if (!safeUrl) {
        res.status(400).json({ error: 'URL spreadsheet tidak valid.' });
        return;
      }

      const rows = await db.select().from(orgSettings).limit(1);
      if (!rows[0]) {
        res.status(404).json({ error: 'Pengaturan organisasi tidak ditemukan.' });
        return;
      }

      const [updated] = await db
        .update(orgSettings)
        .set({
          sheetsSpreadsheetId: parsed.data.spreadsheetId,
          sheetsSpreadsheetUrl: safeUrl,
          updatedAt: new Date(),
        })
        .where(eq(orgSettings.id, rows[0].id))
        .returning();

      await writeAuditLog({
        req,
        action: 'LINK_GOOGLE_SHEETS',
        entityType: 'org_settings',
        entityId: updated.id,
        details: `Menghubungkan Google Spreadsheet ID ${parsed.data.spreadsheetId}`,
      });

      res.json({ settings: updated });
    } catch (error) {
      console.error('Save sheets config error:', error);
      res.status(500).json({ error: 'Gagal menyimpan tautan Google Sheets.' });
    }
  },
);

const syncLogSchema = z.object({
  activityId: z.number().int().positive().nullable().optional(),
  spreadsheetId: z.string().trim().max(200).nullable().optional(),
  worksheetName: z.string().trim().min(1).max(150),
  syncScope: z.enum(['full', 'agenda', 'transaction']),
  status: z.enum(['success', 'failed']),
  rowsSynced: z.number().int().min(0).default(0),
  errorMessage: z.string().trim().max(500).nullable().optional(),
});

agendaFinanceRouter.post(
  '/sheets/sync-log',
  requireAuth,
  requirePermission('finance:write'),
  async (req: AuthRequest, res) => {
    try {
      const parsed = syncLogSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Payload log sinkronisasi tidak valid.' });
        return;
      }

      const now = new Date();
      await db.transaction(async (tx) => {
        await tx.insert(sheetsSyncLogs).values({
          activityId: parsed.data.activityId ?? null,
          spreadsheetId: parsed.data.spreadsheetId ?? null,
          worksheetName: parsed.data.worksheetName,
          syncScope: parsed.data.syncScope,
          status: parsed.data.status,
          rowsSynced: parsed.data.rowsSynced,
          errorMessage: parsed.data.errorMessage ?? null,
          triggeredBy: req.authUser!.id,
        });

        const settingsRows = await tx.select({ id: orgSettings.id }).from(orgSettings).limit(1);
        if (settingsRows[0]) {
          await tx
            .update(orgSettings)
            .set(
              parsed.data.status === 'success'
                ? { sheetsLastSyncedAt: now, sheetsLastSyncError: null, updatedAt: now }
                : { sheetsLastSyncError: parsed.data.errorMessage ?? 'Sinkronisasi gagal', updatedAt: now },
            )
            .where(eq(orgSettings.id, settingsRows[0].id));
        }

        if (parsed.data.activityId) {
          await tx
            .update(activities)
            .set({
              sheetsSyncStatus: parsed.data.status === 'success' ? 'tersinkron' : 'gagal',
              sheetsLastSyncedAt: parsed.data.status === 'success' ? now : undefined,
              sheetsSyncError: parsed.data.status === 'success' ? null : parsed.data.errorMessage ?? 'Gagal sinkronisasi',
              updatedAt: now,
            })
            .where(eq(activities.id, parsed.data.activityId));

          await tx
            .update(transactions)
            .set({
              sheetsSyncStatus: parsed.data.status === 'success' ? 'tersinkron' : 'gagal',
              sheetsSyncedAt: parsed.data.status === 'success' ? now : undefined,
            })
            .where(and(eq(transactions.activityId, parsed.data.activityId), eq(transactions.isDeleted, false)));
        } else if (parsed.data.syncScope === 'full') {
          await tx
            .update(activities)
            .set({
              sheetsSyncStatus: parsed.data.status === 'success' ? 'tersinkron' : 'gagal',
              sheetsLastSyncedAt: parsed.data.status === 'success' ? now : undefined,
              sheetsSyncError: parsed.data.status === 'success' ? null : parsed.data.errorMessage ?? 'Gagal sinkronisasi',
            })
            .where(eq(activities.isDeleted, false));

          await tx
            .update(transactions)
            .set({
              sheetsSyncStatus: parsed.data.status === 'success' ? 'tersinkron' : 'gagal',
              sheetsSyncedAt: parsed.data.status === 'success' ? now : undefined,
            })
            .where(eq(transactions.isDeleted, false));
        }
      });

      res.status(201).json({ ok: true });
    } catch (error) {
      console.error('Record sheets sync log error:', error);
      res.status(500).json({ error: 'Gagal mencatat log sinkronisasi.' });
    }
  },
);
