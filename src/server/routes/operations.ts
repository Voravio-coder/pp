import { Router } from 'express';
import { and, desc, eq, gte, ilike, isNull, lte, notInArray, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  activities,
  activityParticipants,
  announcements,
  calendarEvents,
  divisions,
  documentationAlbums,
  documentationPhotos,
  inventoryItems,
  inventoryLoans,
  letters,
  members,
  notifications,
  transactionRevisions,
  transactions,
} from '../../db/schema.ts';
import { getJakartaToday } from '../../shared/datetime.ts';
import { hasPermission } from '../../shared/rbac.ts';
import {
  type AuthRequest,
  optionalAuth,
  requireAuth,
  requirePermission,
  writeAuditLog,
} from '../auth-middleware.ts';
import { sanitizeSafeUrl } from '../security.ts';

export const operationsRouter = Router();

// ==================== FINANCE & TREASURY ====================
operationsRouter.get('/finance/summary', optionalAuth, async (req, res) => {
  try {
    const month = String(req.query['month'] || '').trim(); // YYYY-MM
    const year = String(req.query['year'] || '').trim(); // YYYY

    const [allTxRows, allActRows, allPartRows] = await Promise.all([
      db
        .select({
          id: transactions.id,
          type: transactions.type,
          category: transactions.category,
          sourceOrTarget: transactions.sourceOrTarget,
          txDate: transactions.txDate,
          amount: transactions.amount,
          activityId: transactions.activityId,
          participantId: transactions.participantId,
          paymentMethod: transactions.paymentMethod,
          status: transactions.status,
        })
        .from(transactions)
        .where(eq(transactions.isDeleted, false)),
      db
        .select({
          id: activities.id,
          title: activities.title,
          status: activities.status,
          category: activities.category,
          startAt: activities.startAt,
          budgetPlanned: activities.budgetPlanned,
          contributionPerPerson: activities.contributionPerPerson,
        })
        .from(activities)
        .where(eq(activities.isDeleted, false)),
      db
        .select({
          id: activityParticipants.id,
          activityId: activityParticipants.activityId,
          guestName: activityParticipants.guestName,
          memberName: members.fullName,
          targetContribution: activityParticipants.targetContribution,
          registrationStatus: activityParticipants.registrationStatus,
        })
        .from(activityParticipants)
        .leftJoin(members, eq(activityParticipants.memberId, members.id)),
    ]);

    const actMap = new Map(allActRows.map((a) => [a.id, a]));
    const activeTx = allTxRows.filter(
      (t) => t.status !== 'ditolak' && (!t.activityId || actMap.has(t.activityId)),
    );
    const approvedTx = activeTx.filter((t) => t.status === 'disetujui');
    const pendingTx = activeTx.filter((t) => t.status === 'menunggu');

    const sumByType = (list: typeof activeTx, type: 'pemasukan' | 'pengeluaran') =>
      list.filter((t) => t.type === type).reduce((acc, t) => acc + Number(t.amount), 0);

    const totalIncome = sumByType(approvedTx, 'pemasukan');
    const totalExpense = sumByType(approvedTx, 'pengeluaran');
    const pendingIncome = sumByType(pendingTx, 'pemasukan');
    const pendingExpense = sumByType(pendingTx, 'pengeluaran');

    const matchesPeriod = (txDate: string) => {
      if (month && /^\d{4}-\d{2}$/.test(month)) return txDate.startsWith(month);
      if (year && /^\d{4}$/.test(year)) return txDate.startsWith(year);
      return true;
    };

    const periodApproved = approvedTx.filter((t) => matchesPeriod(t.txDate));
    const periodAll = activeTx.filter((t) => matchesPeriod(t.txDate));
    const periodIncome = sumByType(periodApproved, 'pemasukan');
    const periodExpense = sumByType(periodApproved, 'pengeluaran');

    // Monthly recap (both approved & recorded totals so pending expenses also surface clearly)
    const monthMap = new Map<
      string,
      {
        month: string;
        income: number;
        expense: number;
        approvedIncome: number;
        approvedExpense: number;
        pendingIncome: number;
        pendingExpense: number;
      }
    >();
    for (const t of activeTx) {
      const mKey = t.txDate.slice(0, 7);
      if (!mKey) continue;
      const prev = monthMap.get(mKey) ?? {
        month: mKey,
        income: 0,
        expense: 0,
        approvedIncome: 0,
        approvedExpense: 0,
        pendingIncome: 0,
        pendingExpense: 0,
      };
      const amt = Number(t.amount);
      if (t.type === 'pemasukan') {
        prev.income += amt;
        if (t.status === 'disetujui') prev.approvedIncome += amt;
        else prev.pendingIncome += amt;
      } else {
        prev.expense += amt;
        if (t.status === 'disetujui') prev.approvedExpense += amt;
        else prev.pendingExpense += amt;
      }
      monthMap.set(mKey, prev);
    }
    const monthlyRecap = Array.from(monthMap.values())
      .sort((a, b) => a.month.localeCompare(b.month))
      .slice(-12);

    // Build participant status per agenda
    const partsByActivity = new Map<
      number,
      Array<{
        id: number;
        name: string;
        target: number;
        paid: number;
        pendingPaid: number;
        paymentStatus: 'lunas' | 'sebagian' | 'belum_bayar' | 'dibatalkan';
      }>
    >();

    for (const p of allPartRows) {
      const act = actMap.get(p.activityId);
      if (!act) continue;
      const pIncome = activeTx.filter((t) => t.type === 'pemasukan' && t.participantId === p.id);
      const confirmed = pIncome.filter((t) => t.status === 'disetujui').reduce((s, t) => s + Number(t.amount), 0);
      const pend = pIncome.filter((t) => t.status === 'menunggu').reduce((s, t) => s + Number(t.amount), 0);
      const recordedTotal = confirmed + pend;
      const target = Number(p.targetContribution) > 0 ? Number(p.targetContribution) : Number(act.contributionPerPerson || 0);
      let paymentStatus: 'lunas' | 'sebagian' | 'belum_bayar' | 'dibatalkan' = 'belum_bayar';
      if (p.registrationStatus === 'dibatalkan') {
        paymentStatus = 'dibatalkan';
      } else if (target > 0 ? recordedTotal >= target : recordedTotal > 0) {
        paymentStatus = 'lunas';
      } else if (recordedTotal > 0) {
        paymentStatus = 'sebagian';
      }

      const list = partsByActivity.get(p.activityId) ?? [];
      list.push({
        id: p.id,
        name: p.memberName || p.guestName || 'Peserta',
        target,
        paid: confirmed,
        pendingPaid: pend,
        paymentStatus,
      });
      partsByActivity.set(p.activityId, list);
    }

    // Build incomeGroups and expenseGroups (including both approved & pending amounts!)
    const buildGroups = (txType: 'pemasukan' | 'pengeluaran') => {
      const map = new Map<
        string,
        {
          key: string;
          label: string;
          activityId: number | null;
          activityTitle: string | null;
          activityStatus: string | null;
          approvedAmount: number;
          pendingAmount: number;
          totalAmount: number;
          txCount: number;
        }
      >();
      for (const t of periodAll) {
        if (t.type !== txType) continue;
        const act = t.activityId ? actMap.get(t.activityId) : undefined;
        const key = t.activityId ? `agenda-${t.activityId}` : `cat-${t.category}`;
        const label = act ? `Agenda: ${act.title}` : t.category;
        const prev = map.get(key) ?? {
          key,
          label,
          activityId: t.activityId ?? null,
          activityTitle: act?.title ?? null,
          activityStatus: act?.status ?? null,
          approvedAmount: 0,
          pendingAmount: 0,
          totalAmount: 0,
          txCount: 0,
        };
        const amt = Number(t.amount);
        if (t.status === 'disetujui') prev.approvedAmount += amt;
        else prev.pendingAmount += amt;
        prev.totalAmount += amt;
        prev.txCount += 1;
        map.set(key, prev);
      }
      return Array.from(map.values()).sort((a, b) => b.totalAmount - a.totalAmount);
    };

    // Category breakdowns for charts
    const buildCategoryBreakdown = (txType: 'pemasukan' | 'pengeluaran') => {
      const map = new Map<
        string,
        { category: string; approvedAmount: number; pendingAmount: number; totalAmount: number; txCount: number }
      >();
      for (const t of periodAll) {
        if (t.type !== txType) continue;
        const catLabel = t.category.startsWith('Agenda: ') ? 'Patungan Agenda' : t.category;
        const prev = map.get(catLabel) ?? {
          category: catLabel,
          approvedAmount: 0,
          pendingAmount: 0,
          totalAmount: 0,
          txCount: 0,
        };
        const amt = Number(t.amount);
        if (t.status === 'disetujui') prev.approvedAmount += amt;
        else prev.pendingAmount += amt;
        prev.totalAmount += amt;
        prev.txCount += 1;
        map.set(catLabel, prev);
      }
      return Array.from(map.values()).sort((a, b) => b.totalAmount - a.totalAmount);
    };

    // Payment method breakdown
    const pmMap = new Map<string, { method: string; income: number; expense: number; count: number }>();
    for (const t of periodAll) {
      const m = t.paymentMethod || 'Tunai';
      const prev = pmMap.get(m) ?? { method: m, income: 0, expense: 0, count: 0 };
      if (t.type === 'pemasukan') prev.income += Number(t.amount);
      else prev.expense += Number(t.amount);
      prev.count += 1;
      pmMap.set(m, prev);
    }

    // Agenda summaries with participant payment visibility
    const agendaSummaries = allActRows
      .map((act) => {
        const actTx = activeTx.filter((t) => t.activityId === act.id);
        const approvedInc = sumByType(actTx.filter((t) => t.status === 'disetujui'), 'pemasukan');
        const pendingInc = sumByType(actTx.filter((t) => t.status === 'menunggu'), 'pemasukan');
        const approvedExp = sumByType(actTx.filter((t) => t.status === 'disetujui'), 'pengeluaran');
        const pendingExp = sumByType(actTx.filter((t) => t.status === 'menunggu'), 'pengeluaran');
        const pList = partsByActivity.get(act.id) ?? [];
        const paidNames = pList.filter((p) => p.paymentStatus === 'lunas').map((p) => p.name);
        const partialNames = pList.filter((p) => p.paymentStatus === 'sebagian').map((p) => p.name);
        const unpaidNames = pList.filter((p) => p.paymentStatus === 'belum_bayar').map((p) => p.name);
        const totalInc = approvedInc + pendingInc;
        const totalExp = approvedExp + pendingExp;
        return {
          activityId: act.id,
          title: act.title,
          category: act.category,
          status: act.status,
          startAt: act.startAt,
          budgetPlanned: Number(act.budgetPlanned || 0),
          approvedIncome: approvedInc,
          pendingIncome: pendingInc,
          totalIncome: totalInc,
          approvedExpense: approvedExp,
          pendingExpense: pendingExp,
          totalExpense: totalExp,
          remainingBalance: totalInc - totalExp,
          totalParticipants: pList.length,
          lunasCount: paidNames.length,
          sebagianCount: partialNames.length,
          belumBayarCount: unpaidNames.length,
          paidNames,
          partialNames,
          unpaidNames,
          participants: pList,
        };
      })
      .sort((a, b) => b.startAt.localeCompare(a.startAt));

    res.json({
      balance: totalIncome - totalExpense,
      totalIncome,
      totalExpense,
      pendingIncome,
      pendingExpense,
      totalRecordedIncome: totalIncome + pendingIncome,
      totalRecordedExpense: totalExpense + pendingExpense,
      projectedBalance: totalIncome + pendingIncome - (totalExpense + pendingExpense),
      pendingCount: pendingTx.length,
      periodIncome,
      periodExpense,
      periodRecordedIncome: sumByType(periodAll, 'pemasukan'),
      periodRecordedExpense: sumByType(periodAll, 'pengeluaran'),
      incomeGroups: buildGroups('pemasukan'),
      expenseGroups: buildGroups('pengeluaran'),
      incomeByCategory: buildCategoryBreakdown('pemasukan'),
      expenseByCategory: buildCategoryBreakdown('pengeluaran'),
      paymentMethodBreakdown: Array.from(pmMap.values()).sort((a, b) => b.income + b.expense - (a.income + a.expense)),
      agendaSummaries,
      monthlyRecap,
    });
  } catch (error) {
    console.error('Finance summary error:', error);
    res.status(500).json({ error: 'Gagal menghitung ringkasan keuangan.' });
  }
});

operationsRouter.get('/finance/transactions', optionalAuth, async (req, res) => {
  try {
    const page = Math.max(1, Number(req.query['page'] || 1));
    const limit = Math.min(100, Math.max(5, Number(req.query['limit'] || 20)));
    const offset = (page - 1) * limit;

    const type = String(req.query['type'] || '').trim();
    const status = String(req.query['status'] || '').trim();
    const category = String(req.query['category'] || '').trim();
    const search = String(req.query['search'] || '').trim();
    const startDate = String(req.query['startDate'] || '').trim();
    const endDate = String(req.query['endDate'] || '').trim();
    const activityFilter = String(req.query['activityId'] || '').trim();

    const deletedActs = await db
      .select({ id: activities.id })
      .from(activities)
      .where(eq(activities.isDeleted, true));
    const deletedActIds = deletedActs.map((a) => a.id);

    const conditions = [eq(transactions.isDeleted, false)];
    if (deletedActIds.length > 0) {
      conditions.push(or(isNull(transactions.activityId), notInArray(transactions.activityId, deletedActIds))!);
    }
    if (type && type !== 'semua') conditions.push(eq(transactions.type, type));
    if (status && status !== 'semua') conditions.push(eq(transactions.status, status));
    if (category && category !== 'semua') conditions.push(eq(transactions.category, category));
    if (activityFilter === 'none') {
      conditions.push(sql`${transactions.activityId} is null`);
    } else if (activityFilter && Number.isInteger(Number(activityFilter)) && Number(activityFilter) > 0) {
      conditions.push(eq(transactions.activityId, Number(activityFilter)));
    }
    if (startDate && /^\d{4}-\d{2}-\d{2}$/.test(startDate)) conditions.push(gte(transactions.txDate, startDate));
    if (endDate && /^\d{4}-\d{2}-\d{2}$/.test(endDate)) conditions.push(lte(transactions.txDate, endDate));
    if (search) {
      const pattern = `%${search}%`;
      conditions.push(
        or(
          ilike(transactions.txCode, pattern),
          ilike(transactions.sourceOrTarget, pattern),
          ilike(transactions.description, pattern),
          ilike(transactions.category, pattern),
        )!,
      );
    }

    const whereClause = and(...conditions);

    const rows = await db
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
        receiptUrl: transactions.receiptUrl,
        status: transactions.status,
        rejectionReason: transactions.rejectionReason,
        isLocked: transactions.isLocked,
        sheetsSyncStatus: transactions.sheetsSyncStatus,
        approvedAt: transactions.approvedAt,
        createdAt: transactions.createdAt,
      })
      .from(transactions)
      .leftJoin(activities, eq(transactions.activityId, activities.id))
      .where(whereClause)
      .orderBy(desc(transactions.txDate), desc(transactions.id))
      .limit(limit)
      .offset(offset);

    const [countRow] = await db
      .select({ total: sql<number>`count(*)::int` })
      .from(transactions)
      .where(whereClause);

    res.json({
      transactions: rows,
      total: countRow?.total ?? 0,
      page,
      limit,
    });
  } catch (error) {
    console.error('Get transactions error:', error);
    res.status(500).json({ error: 'Gagal memuat daftar transaksi kas.' });
  }
});

const txSchema = z.object({
  type: z.enum(['pemasukan', 'pengeluaran']),
  category: z.string().trim().min(2).max(80),
  sourceOrTarget: z.string().trim().min(2).max(160),
  txDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal YYYY-MM-DD')
    .optional(),
  amount: z.number().int().positive('Nominal harus lebih dari 0').max(1_000_000_000),
  description: z.string().trim().min(3).max(500),
  activityId: z.number().int().positive().nullable().optional(),
  paymentMethod: z.enum(['Tunai', 'Transfer Bank', 'QRIS', 'E-Wallet']).default('Tunai'),
  picName: z.string().trim().max(120).nullable().optional(),
  receiptUrl: z.string().trim().max(500).nullable().optional(),
  autoApprove: z.boolean().optional(),
  idempotencyKey: z.string().trim().min(8).max(120).optional(),
});

operationsRouter.post('/finance/transactions', requireAuth, requirePermission('finance:write'), async (req: AuthRequest, res) => {
  try {
    const parsed = txSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Data transaksi tidak valid.' });
      return;
    }

    const effectiveDate = parsed.data.txDate || getJakartaToday();
    const canApprove = hasPermission(req.authUser!.role, 'finance:approve');
    const shouldApprove = Boolean(parsed.data.autoApprove && canApprove);

    const result = await db.transaction(async (tx) => {
      if (parsed.data.idempotencyKey) {
        const dup = await tx
          .select()
          .from(transactions)
          .where(eq(transactions.idempotencyKey, parsed.data.idempotencyKey))
          .limit(1);
        if (dup.length > 0) return { row: dup[0], orgDeficitWarning: false };
      }

      let orgDeficitWarning = false;
      if (parsed.data.type === 'pengeluaran') {
        const [agg] = await tx
          .select({
            balance: sql<number>`coalesce(sum(case when type = 'pemasukan' and status = 'disetujui' and is_deleted = false then amount when type = 'pengeluaran' and status = 'disetujui' and is_deleted = false then -amount else 0 end), 0)::bigint`,
          })
          .from(transactions);
        if (Number(agg?.balance ?? 0) < parsed.data.amount) {
          orgDeficitWarning = true;
        }
      }

      const [countRow] = await tx.select({ count: sql<number>`count(*)::int` }).from(transactions);
      const nextNum = String((countRow?.count ?? 0) + 1).padStart(3, '0');
      const txCode = `KAS-${effectiveDate.slice(0, 4)}-${nextNum}-${Math.floor(10 + Math.random() * 89)}`;

      const [row] = await tx
        .insert(transactions)
        .values({
          txCode,
          type: parsed.data.type,
          category: parsed.data.category,
          sourceOrTarget: parsed.data.sourceOrTarget,
          txDate: effectiveDate,
          amount: parsed.data.amount,
          description: parsed.data.description,
          activityId: parsed.data.activityId ?? null,
          paymentMethod: parsed.data.paymentMethod,
          picName: parsed.data.picName ?? req.authUser!.displayName,
          receiptUrl: sanitizeSafeUrl(parsed.data.receiptUrl),
          status: shouldApprove ? 'disetujui' : 'menunggu',
          idempotencyKey: parsed.data.idempotencyKey ?? null,
          createdBy: req.authUser!.id,
          approvedBy: shouldApprove ? req.authUser!.id : null,
          approvedAt: shouldApprove ? new Date() : null,
        })
        .returning();

      await tx.insert(transactionRevisions).values({
        transactionId: row.id,
        activityId: row.activityId,
        actionType: 'create',
        previousAmount: null,
        newAmount: row.amount,
        previousDate: null,
        newDate: row.txDate,
        previousStatus: null,
        newStatus: row.status,
        reason: `Pencatatan transaksi buku kas (${row.category})`,
        changedBy: req.authUser!.id,
        changedByName: req.authUser!.displayName,
      });

      if (!shouldApprove) {
        await tx.insert(notifications).values({
          targetRole: 'ketua',
          title: `Persetujuan Transaksi: ${row.txCode}`,
          message: `${row.type === 'pemasukan' ? 'Pemasukan' : 'Pengeluaran'} Rp${row.amount.toLocaleString('id-ID')} (${row.sourceOrTarget}) menunggu persetujuan.`,
          type: 'keuangan',
          referenceType: 'transactions',
          referenceId: row.id,
        });
      }

      return { row, orgDeficitWarning };
    });

    await writeAuditLog({
      req,
      action: 'CREATE_TRANSACTION',
      entityType: 'transactions',
      entityId: result.row.id,
      details: `Mencatat transaksi ${result.row.txCode} (${result.row.type}) Rp${result.row.amount} status=${result.row.status}`,
    });

    res.status(201).json({ transaction: result.row, orgDeficitWarning: result.orgDeficitWarning });
  } catch (error) {
    console.error('Create transaction error:', error);
    res.status(500).json({ error: 'Gagal menyimpan transaksi kas.' });
  }
});

const approvalSchema = z.object({
  decision: z.enum(['disetujui', 'ditolak']),
  rejectionReason: z.string().trim().max(300).optional(),
});

operationsRouter.patch('/finance/transactions/:id/approve', requireAuth, requirePermission('finance:approve'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params['id']);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'ID transaksi tidak valid.' });
      return;
    }

    const parsed = approvalSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Keputusan persetujuan tidak valid.' });
      return;
    }

    const result = await db.transaction(async (tx) => {
      const existingRows = await tx
        .select()
        .from(transactions)
        .where(and(eq(transactions.id, id), eq(transactions.isDeleted, false)))
        .limit(1);
      const existing = existingRows[0];
      if (!existing) throw new Error('NOT_FOUND');
      if (existing.status !== 'menunggu') throw new Error('ALREADY_PROCESSED');

      let orgDeficitWarning = false;
      if (parsed.data.decision === 'disetujui' && existing.type === 'pengeluaran') {
        const [agg] = await tx
          .select({
            balance: sql<number>`coalesce(sum(case when type = 'pemasukan' and status = 'disetujui' and is_deleted = false then amount when type = 'pengeluaran' and status = 'disetujui' and is_deleted = false then -amount else 0 end), 0)::bigint`,
          })
          .from(transactions);
        if (Number(agg?.balance ?? 0) < existing.amount) {
          orgDeficitWarning = true;
        }
      }

      const [row] = await tx
        .update(transactions)
        .set({
          status: parsed.data.decision,
          rejectionReason: parsed.data.decision === 'ditolak' ? parsed.data.rejectionReason || 'Ditolak oleh pemeriksa' : null,
          approvedBy: req.authUser!.id,
          approvedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(transactions.id, id))
        .returning();

      return { row, orgDeficitWarning };
    });

    await writeAuditLog({
      req,
      action: 'APPROVE_TRANSACTION',
      entityType: 'transactions',
      entityId: result.row.id,
      details: `Memutuskan transaksi ${result.row.txCode} -> ${result.row.status}`,
    });

    res.json({ transaction: result.row, orgDeficitWarning: result.orgDeficitWarning });
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === 'NOT_FOUND') {
        res.status(404).json({ error: 'Transaksi tidak ditemukan.' });
        return;
      }
      if (error.message === 'ALREADY_PROCESSED') {
        res.status(400).json({ error: 'Transaksi ini sudah diproses sebelumnya.' });
        return;
      }
    }
    console.error('Approve transaction error:', error);
    res.status(500).json({ error: 'Gagal memproses persetujuan transaksi.' });
  }
});

operationsRouter.delete('/finance/transactions/:id', requireAuth, requirePermission('finance:write'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params['id']);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'ID transaksi tidak valid.' });
      return;
    }
    const existing = await db
      .select()
      .from(transactions)
      .where(and(eq(transactions.id, id), eq(transactions.isDeleted, false)))
      .limit(1);
    if (!existing[0]) {
      res.status(404).json({ error: 'Transaksi tidak ditemukan.' });
      return;
    }
    if ((existing[0].isLocked || existing[0].status === 'disetujui') && !hasPermission(req.authUser!.role, 'finance:correct')) {
      res.status(403).json({ error: 'Transaksi yang sudah disetujui atau dikunci hanya dapat dihapus oleh pengurus berwenang.' });
      return;
    }

    await db.transaction(async (tx) => {
      await tx
        .update(transactions)
        .set({ isDeleted: true, updatedAt: new Date() })
        .where(and(eq(transactions.id, id), eq(transactions.isDeleted, false)));

      if (existing[0].activityId) {
        await tx.insert(transactionRevisions).values({
          transactionId: existing[0].id,
          activityId: existing[0].activityId,
          actionType: 'delete',
          previousAmount: Number(existing[0].amount),
          newAmount: 0,
          previousDate: existing[0].txDate,
          newDate: existing[0].txDate,
          previousStatus: existing[0].status,
          newStatus: 'ditolak',
          reason: 'Penghapusan pencatatan transaksi',
          changedBy: req.authUser!.id,
          changedByName: req.authUser!.displayName,
        });

        await tx
          .update(activities)
          .set({ sheetsSyncStatus: 'belum_disinkronkan', updatedAt: new Date() })
          .where(eq(activities.id, existing[0].activityId));
      }
    });

    await writeAuditLog({
      req,
      action: 'DELETE_TRANSACTION',
      entityType: 'transactions',
      entityId: id,
      details: `Menghapus transaksi ${existing[0].txCode} (${existing[0].sourceOrTarget} Rp${existing[0].amount})`,
    });
    res.json({ ok: true });
  } catch (error) {
    console.error('Delete transaction error:', error);
    res.status(500).json({ error: 'Gagal menghapus transaksi.' });
  }
});

// ==================== INVENTORY & LOANS ====================
operationsRouter.get('/inventory/items', optionalAuth, async (req, res) => {
  try {
    const search = String(req.query['search'] || '').trim();
    const condition = String(req.query['condition'] || '').trim();
    const conditions = [eq(inventoryItems.isDeleted, false)];
    if (condition && condition !== 'semua') conditions.push(eq(inventoryItems.condition, condition));
    if (search) {
      const pattern = `%${search}%`;
      conditions.push(or(ilike(inventoryItems.name, pattern), ilike(inventoryItems.itemCode, pattern))!);
    }

    const rows = await db
      .select({
        id: inventoryItems.id,
        itemCode: inventoryItems.itemCode,
        name: inventoryItems.name,
        category: inventoryItems.category,
        quantity: inventoryItems.quantity,
        availableQuantity: inventoryItems.availableQuantity,
        condition: inventoryItems.condition,
        storageLocation: inventoryItems.storageLocation,
        purchaseDate: inventoryItems.purchaseDate,
        purchasePrice: inventoryItems.purchasePrice,
        picMemberId: inventoryItems.picMemberId,
        picName: members.fullName,
        photoUrl: inventoryItems.photoUrl,
        notes: inventoryItems.notes,
      })
      .from(inventoryItems)
      .leftJoin(members, eq(inventoryItems.picMemberId, members.id))
      .where(and(...conditions))
      .orderBy(inventoryItems.itemCode);

    res.json({ items: rows });
  } catch (error) {
    console.error('Get inventory items error:', error);
    res.status(500).json({ error: 'Gagal memuat inventaris.' });
  }
});

const itemSchema = z.object({
  itemCode: z.string().trim().min(3).max(40),
  name: z.string().trim().min(2).max(140),
  category: z.string().trim().min(2).max(80),
  quantity: z.number().int().min(1).max(10000),
  condition: z.enum(['baik', 'perlu_perawatan', 'rusak', 'tidak_tersedia']),
  storageLocation: z.string().trim().min(2).max(160),
  purchaseDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/),
  purchasePrice: z.number().int().min(0),
  picMemberId: z.number().int().positive().nullable().optional(),
  photoUrl: z.string().trim().max(500).nullable().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
});

operationsRouter.post('/inventory/items', requireAuth, requirePermission('inventory:write'), async (req: AuthRequest, res) => {
  try {
    const parsed = itemSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Data inventaris tidak valid.' });
      return;
    }

    const available = parsed.data.condition === 'tidak_tersedia' || parsed.data.condition === 'rusak' ? 0 : parsed.data.quantity;

    const [created] = await db
      .insert(inventoryItems)
      .values({
        ...parsed.data,
        availableQuantity: available,
        picMemberId: parsed.data.picMemberId ?? null,
        photoUrl: sanitizeSafeUrl(parsed.data.photoUrl),
        notes: parsed.data.notes ?? null,
      })
      .returning();

    await writeAuditLog({
      req,
      action: 'CREATE_INVENTORY_ITEM',
      entityType: 'inventory_items',
      entityId: created.id,
      details: `Menambahkan barang inventaris ${created.itemCode} - ${created.name}`,
    });

    res.status(201).json({ item: created });
  } catch (error) {
    console.error('Create inventory item error:', error);
    res.status(400).json({ error: 'Gagal menyimpan barang inventaris. Pastikan kode barang unik.' });
  }
});

operationsRouter.patch('/inventory/items/:id', requireAuth, requirePermission('inventory:write'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params['id']);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'ID barang tidak valid.' });
      return;
    }
    const parsed = itemSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Data perubahan inventaris tidak valid.' });
      return;
    }

    const existing = await db
      .select()
      .from(inventoryItems)
      .where(and(eq(inventoryItems.id, id), eq(inventoryItems.isDeleted, false)))
      .limit(1);
    if (!existing[0]) {
      res.status(404).json({ error: 'Barang inventaris tidak ditemukan.' });
      return;
    }

    const current = existing[0];
    const activeLoans = await db
      .select({ quantity: inventoryLoans.quantity })
      .from(inventoryLoans)
      .where(and(eq(inventoryLoans.itemId, id), eq(inventoryLoans.status, 'dipinjam')));
    const borrowed = activeLoans.reduce((sum, l) => sum + Number(l.quantity), 0);
    const nextQty = parsed.data.quantity ?? current.quantity;
    const nextAvail = Math.max(0, nextQty - borrowed);
    const effectiveCondition = parsed.data.condition ?? current.condition;
    const finalAvail = effectiveCondition === 'tidak_tersedia' || effectiveCondition === 'rusak' ? 0 : nextAvail;

    const safePhoto = parsed.data.photoUrl !== undefined ? sanitizeSafeUrl(parsed.data.photoUrl) : undefined;
    const [updated] = await db
      .update(inventoryItems)
      .set({
        ...parsed.data,
        availableQuantity: finalAvail,
        ...(safePhoto !== undefined ? { photoUrl: safePhoto } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(inventoryItems.id, id), eq(inventoryItems.isDeleted, false)))
      .returning();

    await writeAuditLog({
      req,
      action: 'UPDATE_INVENTORY_ITEM',
      entityType: 'inventory_items',
      entityId: updated.id,
      details: `Memperbarui barang inventaris ${updated.itemCode} - ${updated.name}`,
    });

    res.json({ item: updated });
  } catch (error) {
    console.error('Update inventory item error:', error);
    res.status(500).json({ error: 'Gagal memperbarui barang inventaris.' });
  }
});

operationsRouter.delete('/inventory/items/:id', requireAuth, requirePermission('inventory:write'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params['id']);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'ID barang tidak valid.' });
      return;
    }
    const [deleted] = await db
      .update(inventoryItems)
      .set({ isDeleted: true, updatedAt: new Date() })
      .where(and(eq(inventoryItems.id, id), eq(inventoryItems.isDeleted, false)))
      .returning();
    if (!deleted) {
      res.status(404).json({ error: 'Barang inventaris tidak ditemukan.' });
      return;
    }
    await writeAuditLog({
      req,
      action: 'DELETE_INVENTORY_ITEM',
      entityType: 'inventory_items',
      entityId: id,
      details: `Menghapus barang inventaris #${id}`,
    });
    res.json({ ok: true });
  } catch (error) {
    console.error('Delete inventory item error:', error);
    res.status(500).json({ error: 'Gagal menghapus barang inventaris.' });
  }
});

operationsRouter.get('/inventory/loans', optionalAuth, async (_req, res) => {
  try {
    const rows = await db
      .select({
        id: inventoryLoans.id,
        itemId: inventoryLoans.itemId,
        itemCode: inventoryItems.itemCode,
        itemName: inventoryItems.name,
        borrowerMemberId: inventoryLoans.borrowerMemberId,
        borrowerName: inventoryLoans.borrowerName,
        quantity: inventoryLoans.quantity,
        loanDate: inventoryLoans.loanDate,
        dueDate: inventoryLoans.dueDate,
        returnDate: inventoryLoans.returnDate,
        purpose: inventoryLoans.purpose,
        status: inventoryLoans.status,
        notes: inventoryLoans.notes,
        createdAt: inventoryLoans.createdAt,
      })
      .from(inventoryLoans)
      .innerJoin(inventoryItems, eq(inventoryLoans.itemId, inventoryItems.id))
      .orderBy(desc(inventoryLoans.createdAt));

    res.json({ loans: rows });
  } catch (error) {
    console.error('Get loans error:', error);
    res.status(500).json({ error: 'Gagal memuat riwayat peminjaman.' });
  }
});

const loanSchema = z.object({
  itemId: z.number().int().positive(),
  borrowerMemberId: z.number().int().positive().nullable().optional(),
  borrowerName: z.string().trim().min(2).max(120),
  quantity: z.number().int().min(1).max(100),
  loanDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/),
  dueDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/),
  purpose: z.string().trim().min(3).max(300),
});

operationsRouter.post('/inventory/loans', requireAuth, requirePermission('inventory:loan_request'), async (req: AuthRequest, res) => {
  try {
    const parsed = loanSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Data peminjaman tidak valid.' });
      return;
    }

    const itemRows = await db.select().from(inventoryItems).where(eq(inventoryItems.id, parsed.data.itemId)).limit(1);
    const item = itemRows[0];
    if (!item || item.isDeleted) {
      res.status(404).json({ error: 'Barang inventaris tidak ditemukan.' });
      return;
    }
    if (item.availableQuantity < parsed.data.quantity) {
      res.status(400).json({ error: `Stok tersedia tidak mencukupi (tersedia ${item.availableQuantity} unit).` });
      return;
    }

    const [created] = await db
      .insert(inventoryLoans)
      .values({
        ...parsed.data,
        borrowerMemberId: parsed.data.borrowerMemberId ?? req.authUser!.memberId ?? null,
        status: 'menunggu',
      })
      .returning();

    await db.insert(notifications).values({
      targetRole: 'sekretaris',
      title: `Pengajuan Pinjam: ${item.name}`,
      message: `${parsed.data.borrowerName} mengajukan peminjaman ${parsed.data.quantity} unit hingga ${parsed.data.dueDate}.`,
      type: 'inventaris',
      referenceType: 'inventory_loans',
      referenceId: created.id,
    });

    res.status(201).json({ loan: created });
  } catch (error) {
    console.error('Create loan error:', error);
    res.status(500).json({ error: 'Gagal mengajukan peminjaman inventaris.' });
  }
});

operationsRouter.patch('/inventory/loans/:id/status', requireAuth, requirePermission('inventory:loan_approve'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params['id']);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'ID peminjaman tidak valid.' });
      return;
    }
    const nextStatus = String(req.body?.status || '');
    if (!['dipinjam', 'dikembalikan', 'ditolak'].includes(nextStatus)) {
      res.status(400).json({ error: 'Status peminjaman tidak valid.' });
      return;
    }

    const updated = await db.transaction(async (tx) => {
      const loanRows = await tx.select().from(inventoryLoans).where(eq(inventoryLoans.id, id)).limit(1);
      const loan = loanRows[0];
      if (!loan) throw new Error('NOT_FOUND');

      const itemRows = await tx.select().from(inventoryItems).where(eq(inventoryItems.id, loan.itemId)).limit(1);
      const item = itemRows[0];
      if (!item) throw new Error('NOT_FOUND');

      if (nextStatus === 'dipinjam' && loan.status === 'menunggu') {
        if (item.availableQuantity < loan.quantity) {
          throw new Error('OUT_OF_STOCK');
        }
        await tx
          .update(inventoryItems)
          .set({ availableQuantity: item.availableQuantity - loan.quantity, updatedAt: new Date() })
          .where(eq(inventoryItems.id, item.id));
      } else if (nextStatus === 'dikembalikan' && loan.status === 'dipinjam') {
        await tx
          .update(inventoryItems)
          .set({
            availableQuantity: Math.min(item.quantity, item.availableQuantity + loan.quantity),
            updatedAt: new Date(),
          })
          .where(eq(inventoryItems.id, item.id));
      } else if (!(nextStatus === 'ditolak' && loan.status === 'menunggu')) {
        throw new Error('INVALID_TRANSITION');
      }

      const [row] = await tx
        .update(inventoryLoans)
        .set({
          status: nextStatus,
          returnDate: nextStatus === 'dikembalikan' ? getJakartaToday() : loan.returnDate,
          approvedBy: req.authUser!.id,
          updatedAt: new Date(),
        })
        .where(eq(inventoryLoans.id, id))
        .returning();

      return row;
    });

    await writeAuditLog({
      req,
      action: 'UPDATE_LOAN_STATUS',
      entityType: 'inventory_loans',
      entityId: updated.id,
      details: `Memperbarui status peminjaman #${updated.id} menjadi ${updated.status}`,
    });

    res.json({ loan: updated });
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === 'NOT_FOUND') {
        res.status(404).json({ error: 'Data peminjaman tidak ditemukan.' });
        return;
      }
      if (error.message === 'OUT_OF_STOCK') {
        res.status(400).json({ error: 'Stok barang tersedia tidak mencukupi.' });
        return;
      }
      if (error.message === 'INVALID_TRANSITION') {
        res.status(400).json({ error: 'Perubahan status peminjaman tidak diizinkan.' });
        return;
      }
    }
    console.error('Update loan status error:', error);
    res.status(500).json({ error: 'Gagal memperbarui status peminjaman.' });
  }
});

// ==================== LETTERS & ADMINISTRATION ====================
operationsRouter.get('/letters', optionalAuth, async (req, res) => {
  try {
    const direction = String(req.query['direction'] || '').trim();
    const search = String(req.query['search'] || '').trim();

    const conditions = [eq(letters.isDeleted, false)];
    if (direction && direction !== 'semua') conditions.push(eq(letters.direction, direction));
    if (search) {
      const pattern = `%${search}%`;
      conditions.push(
        or(
          ilike(letters.letterNumber, pattern),
          ilike(letters.subject, pattern),
          ilike(letters.sender, pattern),
          ilike(letters.recipient, pattern),
        )!,
      );
    }

    const rows = await db
      .select()
      .from(letters)
      .where(and(...conditions))
      .orderBy(desc(letters.letterDate), desc(letters.id));

    res.json({ letters: rows });
  } catch (error) {
    console.error('Get letters error:', error);
    res.status(500).json({ error: 'Gagal memuat arsip surat.' });
  }
});

const letterSchema = z.object({
  direction: z.enum(['masuk', 'keluar']),
  letterNumber: z.string().trim().min(3).max(80),
  letterDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/),
  subject: z.string().trim().min(3).max(200),
  sender: z.string().trim().min(2).max(150),
  recipient: z.string().trim().min(2).max(150),
  category: z.string().trim().min(2).max(60),
  attachmentUrl: z.string().trim().max(500).nullable().optional(),
  bodyContent: z.string().trim().max(5000).nullable().optional(),
  status: z.enum(['draf', 'terkirim', 'diterima', 'arsip']),
});

operationsRouter.post('/letters', requireAuth, requirePermission('letters:write'), async (req: AuthRequest, res) => {
  try {
    const parsed = letterSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Data surat tidak valid.' });
      return;
    }

    const [created] = await db
      .insert(letters)
      .values({
        ...parsed.data,
        attachmentUrl: sanitizeSafeUrl(parsed.data.attachmentUrl),
        bodyContent: parsed.data.bodyContent ?? null,
        createdBy: req.authUser!.id,
      })
      .returning();

    await writeAuditLog({
      req,
      action: 'CREATE_LETTER',
      entityType: 'letters',
      entityId: created.id,
      details: `Mencatat surat ${created.direction} ${created.letterNumber} - ${created.subject}`,
    });

    res.status(201).json({ letter: created });
  } catch (error) {
    console.error('Create letter error:', error);
    res.status(500).json({ error: 'Gagal menyimpan arsip surat.' });
  }
});

operationsRouter.patch('/letters/:id', requireAuth, requirePermission('letters:write'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params['id']);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'ID surat tidak valid.' });
      return;
    }
    const parsed = letterSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Data surat tidak valid.' });
      return;
    }
    const safeAttach = parsed.data.attachmentUrl !== undefined ? sanitizeSafeUrl(parsed.data.attachmentUrl) : undefined;
    const [updated] = await db
      .update(letters)
      .set({
        ...parsed.data,
        ...(safeAttach !== undefined ? { attachmentUrl: safeAttach } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(letters.id, id), eq(letters.isDeleted, false)))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Surat tidak ditemukan.' });
      return;
    }

    await writeAuditLog({
      req,
      action: 'UPDATE_LETTER',
      entityType: 'letters',
      entityId: updated.id,
      details: `Memperbarui surat ${updated.letterNumber} - ${updated.subject}`,
    });

    res.json({ letter: updated });
  } catch (error) {
    console.error('Update letter error:', error);
    res.status(500).json({ error: 'Gagal memperbarui surat.' });
  }
});

operationsRouter.delete('/letters/:id', requireAuth, requirePermission('letters:write'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params['id']);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'ID surat tidak valid.' });
      return;
    }
    const [deleted] = await db
      .update(letters)
      .set({ isDeleted: true, updatedAt: new Date() })
      .where(and(eq(letters.id, id), eq(letters.isDeleted, false)))
      .returning();
    if (!deleted) {
      res.status(404).json({ error: 'Surat tidak ditemukan.' });
      return;
    }
    await writeAuditLog({
      req,
      action: 'DELETE_LETTER',
      entityType: 'letters',
      entityId: deleted.id,
      details: `Menghapus surat ${deleted.letterNumber}`,
    });
    res.json({ ok: true });
  } catch (error) {
    console.error('Delete letter error:', error);
    res.status(500).json({ error: 'Gagal menghapus surat.' });
  }
});

// ==================== ANNOUNCEMENTS ====================
operationsRouter.get('/announcements', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.authUser;
    const canManage = user ? hasPermission(user.role, 'announcements:write') : false;
    const isOfficer = Boolean(user && user.role !== 'anggota');

    const rows = await db
      .select()
      .from(announcements)
      .where(eq(announcements.isDeleted, false))
      .orderBy(desc(announcements.isPriority), desc(announcements.publishedAt));

    const visible = rows.filter((a) => {
      if (!canManage && a.status !== 'dipublikasikan') return false;
      if (a.targetAudience === 'pengurus' && !isOfficer) return false;
      if (a.targetAudience === 'divisi' && !isOfficer && a.targetDivisionId && user?.divisionId !== a.targetDivisionId) {
        return false;
      }
      return true;
    });

    res.json({ announcements: visible });
  } catch (error) {
    console.error('Get announcements error:', error);
    res.status(500).json({ error: 'Gagal memuat pengumuman.' });
  }
});

const announcementSchema = z.object({
  title: z.string().trim().min(3).max(160),
  content: z.string().trim().min(5).max(4000),
  category: z.string().trim().min(2).max(60),
  imageUrl: z.string().trim().max(500).nullable().optional(),
  attachmentUrl: z.string().trim().max(500).nullable().optional(),
  targetAudience: z.enum(['semua', 'pengurus', 'divisi']).default('semua'),
  targetDivisionId: z.number().int().positive().nullable().optional(),
  isPriority: z.boolean().default(false),
  status: z.enum(['draf', 'dipublikasikan', 'arsip']).default('dipublikasikan'),
});

operationsRouter.post('/announcements', requireAuth, requirePermission('announcements:write'), async (req: AuthRequest, res) => {
  try {
    const parsed = announcementSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Data pengumuman tidak valid.' });
      return;
    }

    const [created] = await db
      .insert(announcements)
      .values({
        ...parsed.data,
        imageUrl: sanitizeSafeUrl(parsed.data.imageUrl),
        attachmentUrl: sanitizeSafeUrl(parsed.data.attachmentUrl),
        targetDivisionId: parsed.data.targetDivisionId ?? null,
        authorId: req.authUser!.id,
      })
      .returning();

    if (created.status === 'dipublikasikan') {
      await db.insert(notifications).values({
        targetRole: created.targetAudience === 'pengurus' ? 'sekretaris' : null,
        title: `Pengumuman: ${created.title}`,
        message: created.content.slice(0, 120),
        type: 'pengumuman',
        referenceType: 'announcements',
        referenceId: created.id,
      });
    }

    await writeAuditLog({
      req,
      action: 'CREATE_ANNOUNCEMENT',
      entityType: 'announcements',
      entityId: created.id,
      details: `Menerbitkan pengumuman "${created.title}"`,
    });

    res.status(201).json({ announcement: created });
  } catch (error) {
    console.error('Create announcement error:', error);
    res.status(500).json({ error: 'Gagal menyimpan pengumuman.' });
  }
});

operationsRouter.patch('/announcements/:id', requireAuth, requirePermission('announcements:write'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params['id']);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'ID pengumuman tidak valid.' });
      return;
    }
    const parsed = announcementSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Data pengumuman tidak valid.' });
      return;
    }

    const safeImg = parsed.data.imageUrl !== undefined ? sanitizeSafeUrl(parsed.data.imageUrl) : undefined;
    const safeAtt = parsed.data.attachmentUrl !== undefined ? sanitizeSafeUrl(parsed.data.attachmentUrl) : undefined;

    const [updated] = await db
      .update(announcements)
      .set({
        ...parsed.data,
        ...(safeImg !== undefined ? { imageUrl: safeImg } : {}),
        ...(safeAtt !== undefined ? { attachmentUrl: safeAtt } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(announcements.id, id), eq(announcements.isDeleted, false)))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Pengumuman tidak ditemukan.' });
      return;
    }

    await writeAuditLog({
      req,
      action: 'UPDATE_ANNOUNCEMENT',
      entityType: 'announcements',
      entityId: updated.id,
      details: `Memperbarui pengumuman "${updated.title}"`,
    });

    res.json({ announcement: updated });
  } catch (error) {
    console.error('Update announcement error:', error);
    res.status(500).json({ error: 'Gagal memperbarui pengumuman.' });
  }
});

operationsRouter.delete('/announcements/:id', requireAuth, requirePermission('announcements:write'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params['id']);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'ID pengumuman tidak valid.' });
      return;
    }
    const [deleted] = await db
      .update(announcements)
      .set({ isDeleted: true, updatedAt: new Date() })
      .where(and(eq(announcements.id, id), eq(announcements.isDeleted, false)))
      .returning();
    if (!deleted) {
      res.status(404).json({ error: 'Pengumuman tidak ditemukan.' });
      return;
    }
    await writeAuditLog({
      req,
      action: 'DELETE_ANNOUNCEMENT',
      entityType: 'announcements',
      entityId: deleted.id,
      details: `Menghapus pengumuman "${deleted.title}"`,
    });
    res.json({ ok: true });
  } catch (error) {
    console.error('Delete announcement error:', error);
    res.status(500).json({ error: 'Gagal menghapus pengumuman.' });
  }
});

// ==================== DOCUMENTATION ALBUMS ====================
operationsRouter.get('/documentation', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const isOfficer = Boolean(req.authUser && req.authUser.role !== 'anggota');
    const albums = await db
      .select()
      .from(documentationAlbums)
      .where(eq(documentationAlbums.isDeleted, false))
      .orderBy(desc(documentationAlbums.eventDate));

    const photos = await db
      .select()
      .from(documentationPhotos)
      .orderBy(desc(documentationPhotos.createdAt));

    const visibleAlbums = albums
      .filter((al) => isOfficer || al.visibility === 'publik_anggota')
      .map((al) => ({
        ...al,
        photos: photos.filter((p) => p.albumId === al.id),
      }));

    res.json({ albums: visibleAlbums });
  } catch (error) {
    console.error('Get documentation error:', error);
    res.status(500).json({ error: 'Gagal memuat dokumentasi.' });
  }
});

const albumSchema = z.object({
  title: z.string().trim().min(2, 'Judul album minimal 2 karakter.').max(160),
  description: z.string().trim().max(800).optional(),
  category: z.string().trim().min(2, 'Kategori album minimal 2 karakter.').max(60),
  activityId: z.number().int().positive().nullable().optional(),
  eventDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal kegiatan harus YYYY-MM-DD.'),
  visibility: z.enum(['publik_anggota', 'pengurus']).default('publik_anggota'),
  coverUrl: z.string().trim().max(500).nullable().optional(),
  driveFolderId: z.string().trim().max(200).nullable().optional(),
  driveFolderUrl: z.string().trim().max(500).nullable().optional(),
});

operationsRouter.post('/documentation/albums', requireAuth, requirePermission('docs:write'), async (req: AuthRequest, res) => {
  try {
    const parsed = albumSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Data album tidak valid.' });
      return;
    }

    const [created] = await db
      .insert(documentationAlbums)
      .values({
        ...parsed.data,
        description: parsed.data.description?.trim() || `Dokumentasi ${parsed.data.title}`,
        activityId: parsed.data.activityId ?? null,
        coverUrl: sanitizeSafeUrl(parsed.data.coverUrl),
        driveFolderId: parsed.data.driveFolderId ?? null,
        driveFolderUrl: sanitizeSafeUrl(parsed.data.driveFolderUrl),
        createdBy: req.authUser!.id,
      })
      .returning();

    res.status(201).json({ album: created });
  } catch (error) {
    console.error('Create album error:', error);
    res.status(500).json({ error: 'Gagal membuat album dokumentasi.' });
  }
});

operationsRouter.patch('/documentation/albums/:id', requireAuth, requirePermission('docs:write'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params['id']);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'ID album tidak valid.' });
      return;
    }

    const parsed = albumSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Data pembaruan album tidak valid.' });
      return;
    }

    const safeCover = parsed.data.coverUrl !== undefined ? sanitizeSafeUrl(parsed.data.coverUrl) : undefined;
    const safeFolderUrl = parsed.data.driveFolderUrl !== undefined ? sanitizeSafeUrl(parsed.data.driveFolderUrl) : undefined;

    const [updated] = await db
      .update(documentationAlbums)
      .set({
        ...parsed.data,
        ...(safeCover !== undefined ? { coverUrl: safeCover } : {}),
        ...(safeFolderUrl !== undefined ? { driveFolderUrl: safeFolderUrl } : {}),
      })
      .where(and(eq(documentationAlbums.id, id), eq(documentationAlbums.isDeleted, false)))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Album dokumentasi tidak ditemukan.' });
      return;
    }

    res.json({ album: updated });
  } catch (error) {
    console.error('Update album error:', error);
    res.status(500).json({ error: 'Gagal memperbarui album dokumentasi.' });
  }
});

operationsRouter.post('/documentation/albums/:id/photos', requireAuth, requirePermission('docs:write'), async (req: AuthRequest, res) => {
  try {
    const albumId = Number(req.params['id']);
    if (!Number.isInteger(albumId) || albumId <= 0) {
      res.status(400).json({ error: 'ID album tidak valid.' });
      return;
    }

    const albumRows = await db
      .select({ id: documentationAlbums.id })
      .from(documentationAlbums)
      .where(and(eq(documentationAlbums.id, albumId), eq(documentationAlbums.isDeleted, false)))
      .limit(1);
    if (albumRows.length === 0) {
      res.status(404).json({ error: 'Album dokumentasi tidak ditemukan.' });
      return;
    }

    const imageUrl = sanitizeSafeUrl(String(req.body?.imageUrl || ''));
    const caption = String(req.body?.caption || '').trim();
    const mediaType = req.body?.mediaType === 'video' ? 'video' : 'image';
    const driveFileId = typeof req.body?.driveFileId === 'string' && req.body.driveFileId.trim() ? req.body.driveFileId.trim() : null;
    const mimeType = typeof req.body?.mimeType === 'string' && req.body.mimeType.trim() ? req.body.mimeType.trim() : null;
    const thumbnailUrl = sanitizeSafeUrl(req.body?.thumbnailUrl);

    if (!imageUrl || !caption) {
      res.status(400).json({ error: 'Media dan keterangan wajib diisi.' });
      return;
    }

    const [photo] = await db
      .insert(documentationPhotos)
      .values({
        albumId,
        imageUrl,
        caption,
        mediaType,
        driveFileId,
        mimeType,
        thumbnailUrl,
        uploadedBy: req.authUser!.id,
      })
      .returning();

    if (mediaType === 'image') {
      await db
        .update(documentationAlbums)
        .set({ coverUrl: imageUrl })
        .where(and(eq(documentationAlbums.id, albumId), isNull(documentationAlbums.coverUrl)));
    } else if (thumbnailUrl) {
      await db
        .update(documentationAlbums)
        .set({ coverUrl: thumbnailUrl })
        .where(and(eq(documentationAlbums.id, albumId), isNull(documentationAlbums.coverUrl)));
    }

    res.status(201).json({ photo });
  } catch (error) {
    console.error('Upload album media error:', error);
    res.status(500).json({ error: 'Gagal menambahkan media ke album.' });
  }
});

operationsRouter.delete('/documentation/photos/:id', requireAuth, requirePermission('docs:write'), async (req, res) => {
  try {
    const id = Number(req.params['id']);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'ID media tidak valid.' });
      return;
    }
    const [deletedPhoto] = await db
      .delete(documentationPhotos)
      .where(eq(documentationPhotos.id, id))
      .returning();

    if (!deletedPhoto) {
      res.status(404).json({ error: 'Media dokumentasi tidak ditemukan.' });
      return;
    }

    res.json({ ok: true, deletedPhoto });
  } catch (error) {
    console.error('Delete photo error:', error);
    res.status(500).json({ error: 'Gagal menghapus media dokumentasi.' });
  }
});

operationsRouter.delete('/documentation/albums/:id', requireAuth, requirePermission('docs:write'), async (req, res) => {
  try {
    const id = Number(req.params['id']);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'ID album tidak valid.' });
      return;
    }
    const [deleted] = await db
      .update(documentationAlbums)
      .set({ isDeleted: true })
      .where(and(eq(documentationAlbums.id, id), eq(documentationAlbums.isDeleted, false)))
      .returning();
    if (!deleted) {
      res.status(404).json({ error: 'Album dokumentasi tidak ditemukan.' });
      return;
    }
    res.json({ ok: true });
  } catch (error) {
    console.error('Delete album error:', error);
    res.status(500).json({ error: 'Gagal menghapus album.' });
  }
});

// ==================== UNIFIED CALENDAR ====================
operationsRouter.get('/calendar', optionalAuth, async (_req, res) => {
  try {
    const [events, acts, loans] = await Promise.all([
      db.select().from(calendarEvents).orderBy(calendarEvents.startAt),
      db
        .select({
          id: activities.id,
          title: activities.title,
          startAt: activities.startAt,
          endAt: activities.endAt,
          location: activities.location,
          category: activities.category,
          status: activities.status,
        })
        .from(activities)
        .where(eq(activities.isDeleted, false)),
      db
        .select({
          id: inventoryLoans.id,
          borrowerName: inventoryLoans.borrowerName,
          dueDate: inventoryLoans.dueDate,
          loanDate: inventoryLoans.loanDate,
          itemName: inventoryItems.name,
          status: inventoryLoans.status,
        })
        .from(inventoryLoans)
        .innerJoin(inventoryItems, eq(inventoryLoans.itemId, inventoryItems.id))
        .where(eq(inventoryLoans.status, 'dipinjam')),
    ]);

    const unified = [
      ...events.map((e) => ({
        uid: `cal-${e.id}`,
        id: e.id,
        source: 'calendar_events' as const,
        title: e.title,
        category: e.eventType,
        startAt: e.startAt,
        endAt: e.endAt,
        location: e.location,
        description: e.description,
      })),
      ...acts.map((a) => ({
        uid: `act-${a.id}`,
        id: a.id,
        source: 'activities' as const,
        title: a.title,
        category: 'kegiatan',
        status: a.status,
        startAt: a.startAt,
        endAt: a.endAt,
        location: a.location,
        description: `Kategori: ${a.category} · Status: ${a.status}`,
      })),
      ...loans.map((l) => ({
        uid: `loan-${l.id}`,
        id: l.id,
        source: 'inventory_loans' as const,
        title: `Pengembalian: ${l.itemName}`,
        category: 'inventaris',
        startAt: `${l.dueDate}T09:00`,
        endAt: `${l.dueDate}T17:00`,
        location: 'Gudang / Sekretariat',
        description: `Peminjam: ${l.borrowerName} (Dipinjam sejak ${l.loanDate})`,
      })),
    ].sort((a, b) => a.startAt.localeCompare(b.startAt));

    res.json({ events: unified });
  } catch (error) {
    console.error('Get calendar error:', error);
    res.status(500).json({ error: 'Gagal memuat kalender organisasi.' });
  }
});

const calendarSchema = z.object({
  title: z.string().trim().min(3).max(160),
  eventType: z.enum(['rapat', 'agenda', 'tenggat_administrasi']),
  startAt: z.string().trim().min(10).max(40),
  endAt: z.string().trim().min(10).max(40),
  location: z.string().trim().min(2).max(160),
  description: z.string().trim().min(3).max(800),
});

operationsRouter.post('/calendar', requireAuth, requirePermission('calendar:write'), async (req: AuthRequest, res) => {
  try {
    const parsed = calendarSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Data agenda kalender tidak valid.' });
      return;
    }

    const [created] = await db
      .insert(calendarEvents)
      .values({
        ...parsed.data,
        createdBy: req.authUser!.id,
      })
      .returning();

    res.status(201).json({ event: created });
  } catch (error) {
    console.error('Create calendar event error:', error);
    res.status(500).json({ error: 'Gagal menyimpan agenda kalender.' });
  }
});

operationsRouter.delete('/calendar/:id', requireAuth, requirePermission('calendar:write'), async (req, res) => {
  try {
    const id = Number(req.params['id']);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'ID agenda kalender tidak valid.' });
      return;
    }
    const [deleted] = await db.delete(calendarEvents).where(eq(calendarEvents.id, id)).returning();
    if (!deleted) {
      res.status(404).json({ error: 'Agenda kalender tidak ditemukan.' });
      return;
    }
    res.json({ ok: true });
  } catch (error) {
    console.error('Delete calendar event error:', error);
    res.status(500).json({ error: 'Gagal menghapus agenda kalender.' });
  }
});

// ==================== REPORTS & STATISTICS ====================
operationsRouter.get('/reports/overview', optionalAuth, async (req, res) => {
  try {
    const year = String(req.query['year'] || new Date().getFullYear()).trim();

    const membersByDivision = await db
      .select({
        divisionName: sql<string>`coalesce(${divisions.name}, 'Belum Ditentukan')`,
        total: sql<number>`count(*)::int`,
        active: sql<number>`count(*) filter (where ${members.status} = 'aktif')::int`,
      })
      .from(members)
      .leftJoin(divisions, eq(members.divisionId, divisions.id))
      .where(eq(members.isDeleted, false))
      .groupBy(divisions.name);

    const activityByStatus = await db
      .select({
        status: activities.status,
        count: sql<number>`count(*)::int`,
        totalBudget: sql<number>`coalesce(sum(budget_planned), 0)::bigint`,
      })
      .from(activities)
      .where(and(eq(activities.isDeleted, false), ilike(activities.startAt, `${year}%`)))
      .groupBy(activities.status);

    const financeByCategory = await db
      .select({
        type: transactions.type,
        category: transactions.category,
        total: sql<number>`coalesce(sum(amount), 0)::bigint`,
      })
      .from(transactions)
      .where(and(eq(transactions.isDeleted, false), eq(transactions.status, 'disetujui'), ilike(transactions.txDate, `${year}%`)))
      .groupBy(transactions.type, transactions.category);

    const inventoryConditions = await db
      .select({
        condition: inventoryItems.condition,
        itemCount: sql<number>`count(*)::int`,
        totalUnits: sql<number>`coalesce(sum(quantity), 0)::int`,
      })
      .from(inventoryItems)
      .where(eq(inventoryItems.isDeleted, false))
      .groupBy(inventoryItems.condition);

    const letterSummary = await db
      .select({
        direction: letters.direction,
        count: sql<number>`count(*)::int`,
      })
      .from(letters)
      .where(and(eq(letters.isDeleted, false), ilike(letters.letterDate, `${year}%`)))
      .groupBy(letters.direction);

    const memberActivityRank = await db
      .select({
        memberCode: members.memberCode,
        fullName: members.fullName,
        positionTitle: members.positionTitle,
        activityScore: members.activityScore,
        status: members.status,
      })
      .from(members)
      .where(eq(members.isDeleted, false))
      .orderBy(desc(members.activityScore))
      .limit(10);

    res.json({
      year,
      membersByDivision,
      activityByStatus: activityByStatus.map((a) => ({ ...a, totalBudget: Number(a.totalBudget) })),
      financeByCategory: financeByCategory.map((f) => ({ ...f, total: Number(f.total) })),
      inventoryConditions,
      letterSummary,
      memberActivityRank,
    });
  } catch (error) {
    console.error('Reports overview error:', error);
    res.status(500).json({ error: 'Gagal memuat laporan organisasi.' });
  }
});
