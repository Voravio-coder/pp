import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Download,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  History,
  Lock,
  MapPin,
  Pencil,
  Plus,
  Receipt,
  ShieldCheck,
  Trash2,
  TrendingDown,
  TrendingUp,
  Upload,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react';
import { DonutChart } from '../components/FinanceCharts';
import {
  MediaLightboxModal,
  MediaThumbnailCard,
  type MediaItemData,
} from '../components/MediaPlayer';
import {
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  FileUploader,
  FormField,
  Input,
  LoadingState,
  Modal,
  SafeImage,
  SearchBar,
  Select,
  StatusText,
  Textarea,
  useToast,
} from '../components/ui';
import { useAuth } from '../context/AuthContext';
import {
  exportTableToExcel,
  exportTableToPDF,
  formatDateId,
  formatDateTimeId,
  formatRupiah,
} from '../lib/export';
import { authFetch } from '../lib/api';
import { uploadFileToServer } from '../lib/upload';
import { getJakartaToday } from '../shared/datetime';

export interface AgendaFinanceBundle {
  canViewFinance: boolean;
  activity: {
    id: number;
    title: string;
    description: string;
    category: string;
    location: string;
    startAt: string;
    endAt: string;
    picMemberId: number | null;
    picName: string | null;
    divisionId: number | null;
    divisionName: string | null;
    budgetPlanned: number;
    contributionPerPerson: number;
    paymentDeadline: string | null;
    targetParticipants: number;
    status: string;
    coverImageUrl: string | null;
    reportSummary: string | null;
    finalReportJson: string | null;
    completedAt: string | null;
    sheetsSyncStatus: string;
    sheetsLastSyncedAt: string | null;
    sheetsSyncError: string | null;
  };
  participants: Array<{
    id: number;
    memberId: number | null;
    memberName: string | null;
    memberCode: string | null;
    guestName: string | null;
    displayName: string;
    roleInActivity: 'panitia' | 'peserta';
    committeeRole: string | null;
    targetContribution: number;
    confirmedPaid: number;
    pendingPaid: number;
    remainingToPay: number;
    paymentStatus: 'belum_bayar' | 'sebagian' | 'lunas' | 'dibatalkan';
    latestPaymentDate: string | null;
    registrationStatus: string;
    payments: Array<TransactionItem>;
  }>;
  incomeTransactions: Array<TransactionItem>;
  expenseTransactions: Array<TransactionItem>;
  revisions: Array<{
    id: number;
    transactionId: number;
    actionType: string;
    previousAmount: number | null;
    newAmount: number | null;
    previousDate: string | null;
    newDate: string | null;
    previousStatus: string | null;
    newStatus: string | null;
    reason: string;
    changedByName: string;
    createdAt: string;
  }>;
  albums: Array<{
    id: number;
    title: string;
    description: string;
    eventDate: string;
    coverUrl: string | null;
    driveFolderId?: string | null;
    driveFolderUrl?: string | null;
    photos: Array<MediaItemData>;
  }>;
  analytics: {
    totalParticipants: number;
    lunasCount: number;
    sebagianCount: number;
    belumBayarCount: number;
    dibatalkanCount: number;
    paidParticipantCount: number;
    lunasPercentage: number;
    totalIncome: number;
    pendingIncome: number;
    totalExpense: number;
    pendingExpense: number;
    remainingBalance: number;
    isDeficit: boolean;
    deficitAmount: number;
    targetFund: number;
    targetProgressPct: number;
    averagePayment: number;
    paymentCount: number;
    expenseCount: number;
    needsCompletionReminder: boolean;
    timeline: Array<{
      date: string;
      income: number;
      expense: number;
      cumulativeIncome: number;
      cumulativeExpense: number;
    }>;
    expenseByCategory: Array<{
      category: string;
      amount: number;
      approvedAmount?: number;
      pendingAmount?: number;
      totalAmount?: number;
    }>;
  };
}

interface TransactionItem {
  id: number;
  txCode: string;
  type: 'pemasukan' | 'pengeluaran';
  category: string;
  sourceOrTarget: string;
  txDate: string;
  amount: number;
  description: string;
  paymentMethod: string;
  picName: string | null;
  receiptUrl: string | null;
  status: 'menunggu' | 'disetujui' | 'ditolak';
  rejectionReason: string | null;
  isLocked: boolean;
}

interface MemberOption {
  id: number;
  fullName: string;
  memberCode: string;
}

const AGENDA_STATUS_META: Record<
  string,
  { label: string; tone: 'neutral' | 'info' | 'warning' | 'success' | 'danger' }
> = {
  draft: { label: 'Draft', tone: 'neutral' },
  direncanakan: { label: 'Direncanakan', tone: 'info' },
  menunggu_persetujuan: { label: 'Menunggu Persetujuan', tone: 'warning' },
  berlangsung: { label: 'Berlangsung', tone: 'success' },
  menunggu_penyelesaian_laporan: { label: 'Menunggu Penyelesaian Laporan', tone: 'warning' },
  selesai: { label: 'Selesai', tone: 'success' },
  dibatalkan: { label: 'Dibatalkan', tone: 'danger' },
};

const PAYMENT_STATUS_META: Record<
  string,
  { label: string; tone: 'neutral' | 'info' | 'warning' | 'success' | 'danger' }
> = {
  lunas: { label: 'Lunas', tone: 'success' },
  sebagian: { label: 'Sebagian', tone: 'warning' },
  belum_bayar: { label: 'Belum Bayar', tone: 'neutral' },
  dibatalkan: { label: 'Dibatalkan', tone: 'danger' },
};

const EXPENSE_CATEGORIES = [
  'Konsumsi',
  'Perlengkapan',
  'Bahan Kegiatan',
  'Transportasi',
  'Dokumentasi',
  'Operasional',
  'Administrasi',
  'Lainnya',
];

type DetailTab = 'ringkasan' | 'pembayaran' | 'pengeluaran' | 'analitik' | 'dokumentasi' | 'laporan';

export function AgendaDetailWorkspace({
  activityId,
  backLabel = 'Kembali ke Daftar Agenda',
  onBack,
  onEditAgenda,
}: {
  activityId: number;
  backLabel?: string;
  onBack: () => void;
  onEditAgenda?: () => void;
}) {
  const { can, orgConfig, user } = useAuth();
  const { showToast } = useToast();

  const [activeTab, setActiveTab] = useState<DetailTab>('ringkasan');
  const [bundle, setBundle] = useState<AgendaFinanceBundle | null>(null);
  const [members, setMembers] = useState<MemberOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters on Pembayaran tab
  const [partSearch, setPartSearch] = useState('');
  const [partStatusFilter, setPartStatusFilter] = useState('semua');

  // Add Participant modal
  const [addPartOpen, setAddPartOpen] = useState(false);
  const [addPartMode, setAddPartMode] = useState<'member' | 'guest'>('member');
  const [memberSearch, setMemberSearch] = useState('');
  const [selectedMemberIds, setSelectedMemberIds] = useState<number[]>([]);
  const [guestName, setGuestName] = useState('');
  const [partRole, setPartRole] = useState<'peserta' | 'panitia'>('peserta');
  const [committeeRole, setCommitteeRole] = useState('');
  const [targetContribInput, setTargetContribInput] = useState('');
  const [savingPart, setSavingPart] = useState(false);

  // Edit / Delete Participant modal
  const [editParticipant, setEditParticipant] = useState<AgendaFinanceBundle['participants'][number] | null>(null);
  const [editPartName, setEditPartName] = useState('');
  const [editPartRole, setEditPartRole] = useState<'peserta' | 'panitia'>('peserta');
  const [editPartCommittee, setEditPartCommittee] = useState('');
  const [editPartTarget, setEditPartTarget] = useState('');
  const [savingEditPart, setSavingEditPart] = useState(false);
  const [deleteParticipantTarget, setDeleteParticipantTarget] = useState<AgendaFinanceBundle['participants'][number] | null>(null);

  // Synchronous submit lock against accidental double-clicks
  const submittingRef = useRef(false);

  // Record Payment modal
  const [payOpen, setPayOpen] = useState(false);
  const [payParticipantId, setPayParticipantId] = useState('');
  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState(getJakartaToday());
  const [payMethod, setPayMethod] = useState<'Tunai' | 'Transfer Bank' | 'QRIS' | 'E-Wallet'>('Tunai');
  const [payDesc, setPayDesc] = useState('');
  const [payReceipt, setPayReceipt] = useState('');
  const [payAutoApprove, setPayAutoApprove] = useState(true);
  const [payIdempotencyKey, setPayIdempotencyKey] = useState('');
  const [savingPay, setSavingPay] = useState(false);

  // Participant Installment History modal
  const [historyParticipantId, setHistoryParticipantId] = useState<number | null>(null);

  // Record Expense modal
  const [expOpen, setExpOpen] = useState(false);
  const [expName, setExpName] = useState('');
  const [expCategory, setExpCategory] = useState(EXPENSE_CATEGORIES[0]);
  const [expAmount, setExpAmount] = useState('');
  const [expDate, setExpDate] = useState(getJakartaToday());
  const [expPic, setExpPic] = useState(user?.displayName || '');
  const [expMethod, setExpMethod] = useState<'Tunai' | 'Transfer Bank' | 'QRIS' | 'E-Wallet'>('Tunai');
  const [expDesc, setExpDesc] = useState('');
  const [expReceipt, setExpReceipt] = useState('');
  const [expAutoApprove, setExpAutoApprove] = useState(true);
  const [expIdempotencyKey, setExpIdempotencyKey] = useState('');
  const [savingExp, setSavingExp] = useState(false);

  // Correction & Delete Transaction modal
  const [correctTx, setCorrectTx] = useState<TransactionItem | null>(null);
  const [correctSource, setCorrectSource] = useState('');
  const [correctAmount, setCorrectAmount] = useState('');
  const [correctDate, setCorrectDate] = useState('');
  const [correctMethod, setCorrectMethod] = useState<'Tunai' | 'Transfer Bank' | 'QRIS' | 'E-Wallet'>('Tunai');
  const [correctDesc, setCorrectDesc] = useState('');
  const [correctCancel, setCorrectCancel] = useState(false);
  const [correctReason, setCorrectReason] = useState('');
  const [savingCorrect, setSavingCorrect] = useState(false);
  const [deleteTxTarget, setDeleteTxTarget] = useState<TransactionItem | null>(null);

  // Complete Agenda modal
  const [completeOpen, setCompleteOpen] = useState(false);
  const [completeSummary, setCompleteSummary] = useState('');
  const [completing, setCompleting] = useState(false);

  // Documentation media state
  const [albumOpen, setAlbumOpen] = useState(false);
  const [albumTitle, setAlbumTitle] = useState('');
  const [albumDesc, setAlbumDesc] = useState('');
  const [albumCover, setAlbumCover] = useState('');
  const [savingAlbum, setSavingAlbum] = useState(false);
  const [uploadingAlbumId, setUploadingAlbumId] = useState<number | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [uploadStatusText, setUploadStatusText] = useState('');
  const [previewMedia, setPreviewMedia] = useState<MediaItemData | null>(null);
  const [deleteMediaTarget, setDeleteMediaTarget] = useState<MediaItemData | null>(null);

  const loadBundle = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [finRes, memRes] = await Promise.all([
        authFetch(`/api/activities/${activityId}/finance`),
        authFetch('/api/members?limit=500'),
      ]);
      const finJson = (await finRes.json()) as AgendaFinanceBundle & { error?: string };
      if (!finRes.ok) throw new Error(finJson.error || 'Gagal memuat detail agenda.');
      setBundle(finJson);

      if (memRes.ok) {
        const mJson = (await memRes.json()) as { members: MemberOption[] };
        setMembers(mJson.members);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat detail keuangan agenda.');
    } finally {
      setLoading(false);
    }
  }, [activityId]);

  useEffect(() => {
    void loadBundle();
  }, [loadBundle]);

  const filteredParticipants = useMemo(() => {
    if (!bundle) return [];
    return bundle.participants.filter((p) => {
      if (partStatusFilter !== 'semua' && p.paymentStatus !== partStatusFilter) return false;
      if (partSearch.trim()) {
        const q = partSearch.toLowerCase();
        return (
          p.displayName.toLowerCase().includes(q) ||
          (p.memberCode || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [bundle, partSearch, partStatusFilter]);

  const historyParticipant = useMemo(
    () => bundle?.participants.find((p) => p.id === historyParticipantId) ?? null,
    [bundle, historyParticipantId],
  );

  function openAddParticipantModal() {
    if (!bundle) return;
    setAddPartMode('member');
    setMemberSearch('');
    setSelectedMemberIds([]);
    setGuestName('');
    setPartRole('peserta');
    setCommitteeRole('');
    setTargetContribInput(String(bundle.activity.contributionPerPerson || 0));
    setAddPartOpen(true);
  }

  function openEditParticipantModal(p: AgendaFinanceBundle['participants'][number]) {
    setEditParticipant(p);
    setEditPartName(p.displayName);
    setEditPartRole(p.roleInActivity);
    setEditPartCommittee(p.committeeRole || '');
    setEditPartTarget(String(p.targetContribution));
  }

  function openPaymentModal(participantId?: number) {
    if (!bundle) return;
    const targetP = participantId
      ? bundle.participants.find((p) => p.id === participantId)
      : bundle.participants[0];

    setPayParticipantId(targetP ? String(targetP.id) : '');
    const suggested = targetP
      ? targetP.remainingToPay > 0
        ? targetP.remainingToPay
        : targetP.targetContribution || bundle.activity.contributionPerPerson || 50000
      : bundle.activity.contributionPerPerson || 50000;
    setPayAmount(String(suggested));
    setPayDate(getJakartaToday()); // Auto-fill today's Jakarta date
    setPayMethod('Tunai');
    setPayDesc('');
    setPayReceipt('');
    setPayAutoApprove(can('finance:approve'));
    setPayIdempotencyKey(`pay-${activityId}-${crypto.randomUUID()}`);
    setPayOpen(true);
  }

  function openExpenseModal() {
    setExpName('');
    setExpCategory(EXPENSE_CATEGORIES[0]);
    setExpAmount('');
    setExpDate(getJakartaToday()); // Auto-fill today's Jakarta date
    setExpPic(bundle?.activity.picName || user?.displayName || '');
    setExpMethod('Tunai');
    setExpDesc('');
    setExpReceipt('');
    setExpAutoApprove(can('finance:approve'));
    setExpIdempotencyKey(`exp-${activityId}-${crypto.randomUUID()}`);
    setExpOpen(true);
  }

  function openCorrectionModal(tx: TransactionItem, cancelMode = false) {
    setCorrectTx(tx);
    setCorrectSource(tx.sourceOrTarget);
    setCorrectAmount(String(tx.amount));
    setCorrectDate(tx.txDate);
    setCorrectMethod((tx.paymentMethod as 'Tunai' | 'Transfer Bank' | 'QRIS' | 'E-Wallet') || 'Tunai');
    setCorrectDesc(tx.description);
    setCorrectCancel(cancelMode);
    setCorrectReason(cancelMode ? '' : 'Perbaikan pencatatan transaksi');
  }

  async function handleAddParticipants(e: React.FormEvent) {
    e.preventDefault();
    if (submittingRef.current) return;
    submittingRef.current = true;
    setSavingPart(true);
    try {
      const payload =
        addPartMode === 'member'
          ? {
              memberIds: selectedMemberIds,
              roleInActivity: partRole,
              committeeRole: partRole === 'panitia' ? committeeRole : null,
              targetContribution: Number(targetContribInput) || 0,
            }
          : {
              guestName: guestName.trim(),
              roleInActivity: partRole,
              committeeRole: partRole === 'panitia' ? committeeRole : null,
              targetContribution: Number(targetContribInput) || 0,
            };

      const res = await authFetch(`/api/activities/${activityId}/participants/manage`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Gagal menambahkan peserta.');

      showToast('Peserta berhasil ditambahkan ke agenda', 'success');
      setAddPartOpen(false);
      await loadBundle();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menambahkan peserta', 'error');
    } finally {
      submittingRef.current = false;
      setSavingPart(false);
    }
  }

  async function handleSaveEditParticipant(e: React.FormEvent) {
    e.preventDefault();
    if (!editParticipant || submittingRef.current) return;
    submittingRef.current = true;
    setSavingEditPart(true);
    try {
      const res = await authFetch(`/api/activities/${activityId}/participants/${editParticipant.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          displayName: editPartName.trim(),
          roleInActivity: editPartRole,
          committeeRole: editPartRole === 'panitia' ? editPartCommittee.trim() || null : null,
          targetContribution: Number(editPartTarget) || 0,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Gagal menyimpan perubahan peserta.');
      showToast('Data peserta berhasil diperbarui', 'success');
      setEditParticipant(null);
      await loadBundle();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memperbarui peserta', 'error');
    } finally {
      submittingRef.current = false;
      setSavingEditPart(false);
    }
  }

  async function handleDeleteParticipant() {
    if (!deleteParticipantTarget || submittingRef.current) return;
    submittingRef.current = true;
    try {
      const res = await authFetch(`/api/activities/${activityId}/participants/${deleteParticipantTarget.id}`, {
        method: 'DELETE',
      });
      const json = (await res.json()) as { error?: string; deletedPayments?: number };
      if (!res.ok) throw new Error(json.error || 'Gagal menghapus peserta.');
      showToast(
        json.deletedPayments && json.deletedPayments > 0
          ? `Peserta & ${json.deletedPayments} pencatatan pembayarannya berhasil dihapus`
          : 'Peserta berhasil dihapus dari agenda',
        'success',
      );
      setDeleteParticipantTarget(null);
      await loadBundle();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus peserta', 'error');
    } finally {
      submittingRef.current = false;
    }
  }

  async function handleSavePayment(e: React.FormEvent) {
    e.preventDefault();
    if (submittingRef.current) return;
    submittingRef.current = true;
    setSavingPay(true);
    try {
      const res = await authFetch(`/api/activities/${activityId}/payments`, {
        method: 'POST',
        body: JSON.stringify({
          participantId: Number(payParticipantId),
          amount: Number(payAmount),
          txDate: payDate,
          paymentMethod: payMethod,
          description: payDesc.trim() || undefined,
          receiptUrl: payReceipt.trim() || null,
          autoApprove: payAutoApprove,
          idempotencyKey: payIdempotencyKey,
        }),
      });
      const json = (await res.json()) as { error?: string; deduplicated?: boolean };
      if (!res.ok) throw new Error(json.error || 'Gagal mencatat pembayaran.');

      showToast(
        json.deduplicated ? 'Pembayaran sudah tercatat sebelumnya' : 'Pembayaran patungan berhasil dicatat & masuk ke Uang Kas',
        'success',
      );
      setPayOpen(false);
      await loadBundle();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mencatat pembayaran', 'error');
    } finally {
      submittingRef.current = false;
      setSavingPay(false);
    }
  }

  async function handleSaveExpense(e: React.FormEvent) {
    e.preventDefault();
    if (submittingRef.current) return;
    submittingRef.current = true;
    setSavingExp(true);
    try {
      const res = await authFetch(`/api/activities/${activityId}/expenses`, {
        method: 'POST',
        body: JSON.stringify({
          itemName: expName.trim(),
          category: expCategory,
          amount: Number(expAmount),
          txDate: expDate,
          picName: expPic.trim(),
          paymentMethod: expMethod,
          description: expDesc.trim(),
          receiptUrl: expReceipt.trim() || null,
          autoApprove: expAutoApprove,
          idempotencyKey: expIdempotencyKey,
        }),
      });
      const json = (await res.json()) as {
        error?: string;
        agendaDeficitWarning?: boolean;
        orgDeficitWarning?: boolean;
      };
      if (!res.ok) throw new Error(json.error || 'Gagal mencatat pengeluaran.');

      showToast(
        json.agendaDeficitWarning || json.orgDeficitWarning
          ? 'Pengeluaran dicatat ke Uang Kas (saldo minus — tercatat sebagai defisit kas).'
          : 'Pengeluaran agenda berhasil dicatat & masuk ke Uang Kas',
        json.agendaDeficitWarning || json.orgDeficitWarning ? 'info' : 'success',
      );
      setExpOpen(false);
      await loadBundle();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mencatat pengeluaran', 'error');
    } finally {
      submittingRef.current = false;
      setSavingExp(false);
    }
  }

  async function handleSaveCorrection(e: React.FormEvent) {
    e.preventDefault();
    if (!correctTx || submittingRef.current) return;
    submittingRef.current = true;
    setSavingCorrect(true);
    try {
      const res = await authFetch(`/api/transactions/${correctTx.id}/correct`, {
        method: 'PATCH',
        body: JSON.stringify({
          sourceOrTarget: correctSource.trim() || undefined,
          amount: Number(correctAmount),
          txDate: correctDate,
          paymentMethod: correctMethod,
          description: correctDesc.trim(),
          cancel: correctCancel,
          reason: correctReason.trim() || 'Perbaikan pencatatan transaksi',
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Gagal menyimpan koreksi.');

      showToast(
        correctCancel ? 'Transaksi dibatalkan & tercatat di riwayat audit' : 'Koreksi transaksi disimpan & dicatat di audit trail',
        'success',
      );
      setCorrectTx(null);
      await loadBundle();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengoreksi transaksi', 'error');
    } finally {
      submittingRef.current = false;
      setSavingCorrect(false);
    }
  }

  async function handleDeleteTx() {
    if (!deleteTxTarget || submittingRef.current) return;
    submittingRef.current = true;
    try {
      const res = await authFetch(`/api/finance/transactions/${deleteTxTarget.id}`, {
        method: 'DELETE',
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Gagal menghapus pencatatan transaksi.');
      showToast('Pencatatan transaksi berhasil dihapus & saldo kas diperbarui', 'success');
      setDeleteTxTarget(null);
      await loadBundle();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus transaksi', 'error');
    } finally {
      submittingRef.current = false;
    }
  }

  async function handleApproveTx(txId: number, decision: 'disetujui' | 'ditolak') {
    try {
      const res = await authFetch(`/api/finance/transactions/${txId}/approve`, {
        method: 'PATCH',
        body: JSON.stringify({
          decision,
          rejectionReason: decision === 'ditolak' ? 'Ditolak pemeriksa agenda' : undefined,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Gagal memproses transaksi.');
      showToast(decision === 'disetujui' ? 'Transaksi dikonfirmasi' : 'Transaksi ditolak', 'success');
      await loadBundle();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memproses persetujuan', 'error');
    }
  }

  async function handleCompleteAgenda() {
    setCompleting(true);
    try {
      const res = await authFetch(`/api/activities/${activityId}/complete`, {
        method: 'POST',
        body: JSON.stringify({ reportSummary: completeSummary.trim() || undefined }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Gagal menyelesaikan agenda.');

      showToast('Agenda diselesaikan. Laporan akhir disimpan dan transaksi dikunci.', 'success');
      setCompleteOpen(false);
      await loadBundle();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyelesaikan agenda', 'error');
    } finally {
      setCompleting(false);
    }
  }

  async function handleApproveAgenda() {
    try {
      const res = await authFetch(`/api/activities/${activityId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'direncanakan' }),
      });
      if (!res.ok) throw new Error('Gagal menyetujui agenda.');
      showToast('Agenda disetujui', 'success');
      await loadBundle();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyetujui', 'error');
    }
  }

  async function handleAttendanceChange(pid: number, status: string) {
    try {
      const res = await authFetch(`/api/activities/${activityId}/participants/${pid}`, {
        method: 'PATCH',
        body: JSON.stringify({ registrationStatus: status }),
      });
      if (!res.ok) throw new Error('Gagal memperbarui kehadiran.');
      await loadBundle();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal ubah kehadiran', 'error');
    }
  }

  async function handleCreateLinkedAlbum(e: React.FormEvent) {
    e.preventDefault();
    if (!bundle) return;
    setSavingAlbum(true);
    try {
      const res = await authFetch('/api/documentation/albums', {
        method: 'POST',
        body: JSON.stringify({
          title: albumTitle.trim(),
          description: albumDesc.trim(),
          category: bundle.activity.category,
          activityId,
          eventDate: bundle.activity.startAt.slice(0, 10),
          visibility: 'publik_anggota',
          coverUrl: albumCover.trim() || null,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Gagal membuat album dokumentasi.');
      showToast('Album dokumentasi terhubung ke agenda', 'success');
      setAlbumOpen(false);
      setAlbumTitle('');
      setAlbumDesc('');
      setAlbumCover('');
      await loadBundle();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan dokumentasi', 'error');
    } finally {
      setSavingAlbum(false);
    }
  }

  async function handleAlbumMediaUpload(
    album: AgendaFinanceBundle['albums'][number],
    e: React.ChangeEvent<HTMLInputElement>,
  ) {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    setUploadingAlbumId(album.id);
    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const caption =
          file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() || 'Dokumentasi Agenda';

        setUploadStatusText(`Mengunggah media (${i + 1}/${files.length}): ${file.name}`);
        setUploadProgress(Math.round(((i + 0.3) / files.length) * 100));
        const uploaded = await uploadFileToServer(file);

        setUploadProgress(Math.round(((i + 0.85) / files.length) * 100));
        const isVid = uploaded.mimetype.startsWith('video/') || file.type.startsWith('video/');
        const saveRes = await authFetch(`/api/documentation/albums/${album.id}/photos`, {
          method: 'POST',
          body: JSON.stringify({
            imageUrl: uploaded.url,
            caption,
            mediaType: isVid ? 'video' : 'image',
            mimeType: uploaded.mimetype || file.type || null,
          }),
        });
        const saveJson = (await saveRes.json()) as { error?: string };
        if (!saveRes.ok) throw new Error(saveJson.error || 'Gagal menyimpan media ke album.');
      }

      setUploadProgress(100);
      showToast(`${files.length} media berhasil ditambahkan ke album`, 'success');
      await loadBundle();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengunggah media', 'error');
    } finally {
      setUploadingAlbumId(null);
      setUploadProgress(null);
      setUploadStatusText('');
    }
  }

  async function handleDeleteMedia() {
    if (!deleteMediaTarget) return;
    try {
      const res = await authFetch(`/api/documentation/photos/${deleteMediaTarget.id}`, {
        method: 'DELETE',
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Gagal menghapus media.');
      showToast('Media dokumentasi dihapus', 'success');
      setDeleteMediaTarget(null);
      await loadBundle();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus media', 'error');
    }
  }

  function handleExportAgendaPDF() {
    if (!bundle) return;
    const { activity, analytics, participants, expenseTransactions } = bundle;
    exportTableToPDF({
      orgName: orgConfig.orgName,
      title: `Laporan Keuangan & Pelaksanaan Agenda: ${activity.title}`,
      subtitle: `${formatDateId(activity.startAt.slice(0, 10))} – ${formatDateId(activity.endAt.slice(0, 10))} · PJ: ${activity.picName || '-'}`,
      summaryLines: [
        `Target Dana: ${formatRupiah(analytics.targetFund)} (${analytics.targetProgressPct}%)  |  Status: ${AGENDA_STATUS_META[activity.status]?.label || activity.status}`,
        `Total Pemasukan: ${formatRupiah(analytics.totalIncome)}  |  Total Pengeluaran: ${formatRupiah(analytics.totalExpense)}  |  Sisa Dana: ${formatRupiah(analytics.remainingBalance)}`,
        `Peserta: ${analytics.totalParticipants} orang (Lunas: ${analytics.lunasCount}, Sebagian: ${analytics.sebagianCount}, Belum Bayar: ${analytics.belumBayarCount})`,
      ],
      columns: ['Jenis', 'Tanggal', 'Nama / Keperluan', 'Kategori / Metode', 'Nominal', 'Status'],
      rows: [
        ...participants.map((p) => [
          'PATUNGAN',
          p.latestPaymentDate || '-',
          p.displayName,
          `Target ${formatRupiah(p.targetContribution)}`,
          formatRupiah(p.confirmedPaid),
          PAYMENT_STATUS_META[p.paymentStatus]?.label || p.paymentStatus,
        ]),
        ...expenseTransactions.map((e) => [
          'PENGELUARAN',
          e.txDate,
          e.sourceOrTarget,
          `${e.category} (${e.picName || '-'})`,
          `-${formatRupiah(e.amount)}`,
          e.status.toUpperCase(),
        ]),
      ],
      filename: `laporan-agenda-${activity.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    });
  }

  function handleExportAgendaExcel() {
    if (!bundle) return;
    const { activity, incomeTransactions, expenseTransactions } = bundle;
    exportTableToExcel({
      sheetName: activity.title.slice(0, 28),
      title: `Laporan Keuangan Agenda: ${activity.title}`,
      columns: ['Kode', 'Tanggal', 'Jenis', 'Kategori', 'Peserta / Keperluan', 'Metode', 'Penanggung Jawab', 'Nominal (Rp)', 'Status', 'Keterangan'],
      rows: [
        ...incomeTransactions.map((t) => [
          t.txCode,
          t.txDate,
          'Pemasukan Patungan',
          t.category,
          t.sourceOrTarget,
          t.paymentMethod,
          t.picName || '-',
          t.amount,
          t.status,
          t.description,
        ]),
        ...expenseTransactions.map((t) => [
          t.txCode,
          t.txDate,
          'Pengeluaran',
          t.category,
          t.sourceOrTarget,
          t.paymentMethod,
          t.picName || '-',
          t.amount,
          t.status,
          t.description,
        ]),
      ],
      filename: `keuangan-agenda-${activity.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    });
  }

  if (loading) return <LoadingState rows={6} />;
  if (error || !bundle) return <ErrorState message={error || 'Agenda tidak ditemukan.'} onRetry={loadBundle} />;

  const { activity, analytics, participants, incomeTransactions, expenseTransactions, revisions, albums } =
    bundle;
  const statusMeta = AGENDA_STATUS_META[activity.status] || { label: activity.status, tone: 'neutral' };
  const isCompleted = activity.status === 'selesai';
  const isCancelled = activity.status === 'dibatalkan';
  const canWriteAgendaFinance =
    can('finance:write') && !isCancelled && (!isCompleted || can('finance:correct'));
  const canManageParticipants =
    (can('activities:write') || can('finance:write')) && !isCancelled && (!isCompleted || can('finance:correct'));

  // Available DB members not yet added to this agenda
  const existingMemberIds = new Set(participants.map((p) => p.memberId).filter(Boolean));
  const availableMembers = members
    .filter((m) => !existingMemberIds.has(m.id))
    .filter((m) => !memberSearch.trim() || m.fullName.toLowerCase().includes(memberSearch.trim().toLowerCase()));

  // Chart scaling for Analitik tab
  const maxTimelineVal = Math.max(
    1,
    ...analytics.timeline.map((t) => Math.max(t.cumulativeIncome, t.cumulativeExpense)),
  );
  const expenseSlices = analytics.expenseByCategory.map((c) => ({
    label: c.category,
    value: c.totalAmount ?? c.amount,
    approvedValue: c.approvedAmount ?? c.amount,
    pendingValue: c.pendingAmount ?? 0,
  }));
  const paidParticipants = participants.filter((p) => p.paymentStatus === 'lunas');
  const partialParticipants = participants.filter((p) => p.paymentStatus === 'sebagian');
  const unpaidParticipants = participants.filter((p) => p.paymentStatus === 'belum_bayar');

  return (
    <div className="space-y-5">
      {/* Top Breadcrumb & Actions Header */}
      <div className="bg-white border border-[#E4E2DC] rounded-lg p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 text-xs font-semibold text-[#5C6770] hover:text-[#182026] cursor-pointer w-fit"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{backLabel}</span>
          </button>

          <div className="flex flex-wrap items-center gap-2">
            {onEditAgenda && can('activities:write') && (
              <Button type="button" variant="outline" size="sm" onClick={onEditAgenda}>
                <Pencil className="w-3.5 h-3.5" />
                Edit Agenda
              </Button>
            )}
            {can('activities:approve') && activity.status === 'menunggu_persetujuan' && (
              <Button type="button" variant="secondary" size="sm" onClick={handleApproveAgenda}>
                <CheckCircle2 className="w-3.5 h-3.5" />
                Setujui Agenda
              </Button>
            )}
            {can('activities:approve') && !isCompleted && activity.status !== 'dibatalkan' && (
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={() => {
                  setCompleteSummary(activity.reportSummary || '');
                  setCompleteOpen(true);
                }}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                Selesaikan Agenda
              </Button>
            )}
          </div>
        </div>

        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 pt-2 border-t border-[#E4E2DC]">
          <div className="space-y-2 min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <StatusText tone={statusMeta.tone}>{statusMeta.label}</StatusText>
              <span className="text-xs text-[#5C6770]">
                {activity.category} · {activity.divisionName || 'Lintas Bidang'}
              </span>
              {isCompleted && (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1E3A34]">
                  <Lock className="w-3 h-3" />
                  Transaksi Terkunci
                </span>
              )}
            </div>
            <h2 className="font-display text-xl md:text-2xl font-bold text-[#182026]">
              {activity.title}
            </h2>
            <p className="text-sm text-[#5C6770] max-w-3xl leading-relaxed">{activity.description}</p>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-[#5C6770] pt-1">
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-[#A91D22]" />
                <span className="font-mono tabular-nums">
                  {formatDateTimeId(activity.startAt)} — {formatDateTimeId(activity.endAt)} WIB
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5" />
                <span>{activity.location}</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5" />
                <span>PJ: {activity.picName || 'Belum ditentukan'}</span>
              </span>
              {activity.paymentDeadline && (
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5" />
                  <span>Batas bayar: {formatDateId(activity.paymentDeadline)}</span>
                </span>
              )}
            </div>
          </div>

          {activity.coverImageUrl && (
            <SafeImage
              src={activity.coverImageUrl}
              alt={activity.title}
              className="w-full lg:w-56 h-32 object-cover rounded-lg border border-[#E4E2DC] shrink-0"
              fallbackText={activity.category}
            />
          )}
        </div>
      </div>

      {/* Warning Banners */}
      {analytics.needsCompletionReminder && (
        <div className="bg-[#FFFBEB] border border-[#FDE68A] rounded-lg px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[#92400E]">
          <div className="flex items-center gap-2.5">
            <Clock className="w-4 h-4 shrink-0" />
            <span>
              <strong>Pengingat Penyelesaian:</strong> Jadwal kegiatan telah berakhir. Periksa seluruh catatan
              pembayaran & pengeluaran, lalu gunakan tombol <strong>Selesaikan Agenda</strong> jika laporan siap.
            </span>
          </div>
          {can('activities:approve') && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setCompleteSummary(activity.reportSummary || '');
                setCompleteOpen(true);
              }}
            >
              Periksa & Selesaikan
            </Button>
          )}
        </div>
      )}

      {bundle.canViewFinance && analytics.isDeficit && (
        <div className="bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-4 py-3 flex items-center gap-2.5 text-xs text-[#991B1B]">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>
            <strong>Peringatan Kekurangan Dana Agenda:</strong> Pengeluaran melebihi pemasukan patungan yang
            terkumpul sebesar{' '}
            <strong className="font-mono tabular-nums">{formatRupiah(analytics.deficitAmount)}</strong>. Selisih
            sementara ditanggung oleh Kas Organisasi.
          </span>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="bg-white border border-[#E4E2DC] rounded-lg p-1.5 flex items-center gap-1 overflow-x-auto">
        {(
          [
            { id: 'ringkasan', label: 'Ringkasan' },
            { id: 'pembayaran', label: `Pembayaran (${participants.length})` },
            ...(bundle.canViewFinance
              ? [
                  { id: 'pengeluaran', label: `Pengeluaran (${expenseTransactions.length})` },
                  { id: 'analitik', label: 'Analitik' },
                ]
              : []),
            { id: 'dokumentasi', label: `Dokumentasi (${albums.length})` },
            ...(bundle.canViewFinance ? [{ id: 'laporan', label: 'Laporan' }] : []),
          ] as Array<{ id: DetailTab; label: string }>
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            className={`px-3.5 h-9 rounded-md text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
              activeTab === t.id
                ? 'bg-[#A91D22] text-white'
                : 'text-[#5C6770] hover:text-[#182026] hover:bg-[#F7F6F2]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* ==================== TAB 1: RINGKASAN ==================== */}
      {activeTab === 'ringkasan' && (
        <div className="space-y-5">
          {bundle.canViewFinance && (
            <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-[#1E3A34] text-white rounded-lg p-5">
                <div className="flex items-center justify-between text-xs text-white/75">
                  <span>Sisa Dana Agenda</span>
                  <Wallet className="w-4 h-4" />
                </div>
                <p className="font-mono tabular-nums text-2xl font-bold mt-2">
                  {formatRupiah(analytics.remainingBalance)}
                </p>
                <p className="text-[11px] text-white/75 mt-1">
                  Pemasukan dikurangi pengeluaran disetujui
                </p>
              </div>
              <div className="bg-white border border-[#E4E2DC] rounded-lg p-5">
                <div className="flex items-center justify-between text-xs text-[#5C6770]">
                  <span>Total Pemasukan Agenda</span>
                  <TrendingUp className="w-4 h-4 text-[#15803D]" />
                </div>
                <p className="font-mono tabular-nums text-xl font-bold text-[#15803D] mt-2">
                  +{formatRupiah(analytics.totalIncome)}
                </p>
                <p className="text-[11px] text-[#5C6770] mt-1">
                  Target: {formatRupiah(analytics.targetFund)} ({analytics.targetProgressPct}%)
                </p>
              </div>
              <div className="bg-white border border-[#E4E2DC] rounded-lg p-5">
                <div className="flex items-center justify-between text-xs text-[#5C6770]">
                  <span>Total Pengeluaran Agenda</span>
                  <TrendingDown className="w-4 h-4 text-[#B91C1C]" />
                </div>
                <p className="font-mono tabular-nums text-xl font-bold text-[#B91C1C] mt-2">
                  -{formatRupiah(analytics.totalExpense)}
                </p>
                <p className="text-[11px] text-[#5C6770] mt-1">
                  {analytics.expenseCount} pos disetujui
                  {analytics.pendingExpense > 0 && ` · ${formatRupiah(analytics.pendingExpense)} menunggu`}
                </p>
              </div>
              <div className="bg-white border border-[#E4E2DC] rounded-lg p-5">
                <div className="flex items-center justify-between text-xs text-[#5C6770]">
                  <span>Peserta Lunas / Terdaftar</span>
                  <Users className="w-4 h-4 text-[#A91D22]" />
                </div>
                <p className="font-mono tabular-nums text-2xl font-bold text-[#182026] mt-2">
                  {analytics.lunasCount} / {analytics.totalParticipants}
                </p>
                <p className="text-[11px] text-[#5C6770] mt-1">
                  Sebagian: {analytics.sebagianCount} · Belum: {analytics.belumBayarCount}
                </p>
              </div>
            </section>
          )}

          {/* Target Progress & Financial Info */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 bg-white border border-[#E4E2DC] rounded-lg p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base font-semibold text-[#182026]">
                  Progres Pengumpulan Dana & Patungan
                </h3>
                <span className="font-mono tabular-nums text-sm font-bold text-[#A91D22]">
                  {analytics.targetProgressPct}%
                </span>
              </div>
              <div className="w-full h-3 bg-[#EFECE5] rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#1E3A34] transition-all duration-300"
                  style={{ width: `${Math.min(100, analytics.targetProgressPct)}%` }}
                />
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-2 border-t border-[#E4E2DC] text-xs">
                <div>
                  <p className="text-[#5C6770]">Nominal Patungan / Orang</p>
                  <p className="font-mono tabular-nums font-semibold text-[#182026] mt-0.5">
                    {formatRupiah(activity.contributionPerPerson)}
                  </p>
                </div>
                <div>
                  <p className="text-[#5C6770]">Target Peserta</p>
                  <p className="font-mono tabular-nums font-semibold text-[#182026] mt-0.5">
                    {activity.targetParticipants} orang
                  </p>
                </div>
                <div>
                  <p className="text-[#5C6770]">Rata-Rata Pembayaran</p>
                  <p className="font-mono tabular-nums font-semibold text-[#182026] mt-0.5">
                    {formatRupiah(analytics.averagePayment)}
                  </p>
                </div>
              </div>
              {canWriteAgendaFinance && (
                <div className="flex flex-wrap gap-2 pt-2">
                  <Button type="button" size="sm" onClick={openAddParticipantModal}>
                    <UserPlus className="w-3.5 h-3.5" />
                    Tambah Peserta
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={participants.length === 0}
                    onClick={() => openPaymentModal()}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Catat Pembayaran
                  </Button>
                  <Button type="button" size="sm" variant="outline" onClick={openExpenseModal}>
                    <Receipt className="w-3.5 h-3.5" />
                    Catat Pengeluaran
                  </Button>
                </div>
              )}
            </div>

            <div className="lg:col-span-5 bg-white border border-[#E4E2DC] rounded-lg p-5 space-y-3">
              <h3 className="font-display text-base font-semibold text-[#182026]">
                Ringkasan Aktivitas Terbaru
              </h3>
              {incomeTransactions.length === 0 && expenseTransactions.length === 0 ? (
                <p className="text-xs text-[#5C6770]">
                  Belum ada catatan transaksi pada agenda ini. Mulai tambahkan peserta dan catat patungan.
                </p>
              ) : (
                <div className="divide-y divide-[#E4E2DC]">
                  {[...incomeTransactions, ...expenseTransactions]
                    .sort((a, b) => b.id - a.id)
                    .slice(0, 5)
                    .map((t) => (
                      <div key={t.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <p className="font-semibold text-[#182026] truncate">{t.sourceOrTarget}</p>
                          <p className="text-[#5C6770] truncate">
                            {formatDateId(t.txDate)} · {t.txCode}
                          </p>
                        </div>
                        <span
                          className={`font-mono tabular-nums font-semibold shrink-0 ${
                            t.type === 'pemasukan' ? 'text-[#15803D]' : 'text-[#B91C1C]'
                          }`}
                        >
                          {t.type === 'pemasukan' ? '+' : '-'}
                          {formatRupiah(t.amount)}
                        </span>
                      </div>
                    ))}
                </div>
              )}
            </div>
          </div>

          {/* Inline Siapa yang Sudah Bayar Summary */}
          <div className="bg-white border border-[#E4E2DC] rounded-lg p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#E4E2DC]">
              <div>
                <h3 className="font-display text-base font-semibold text-[#182026]">
                  Status Pembayaran Peserta (Siapa Sudah Bayar)
                </h3>
                <p className="text-xs text-[#5C6770] mt-0.5">
                  Pantau langsung anggota/peserta yang sudah lunas, mencicil sebagian, atau belum membayar.
                </p>
              </div>
              <Button type="button" variant="outline" size="sm" onClick={() => setActiveTab('pembayaran')}>
                Kelola Semua Peserta ({participants.length})
              </Button>
            </div>

            {participants.length === 0 ? (
              <p className="text-xs text-[#5C6770]">
                Belum ada peserta terdaftar pada agenda ini. Klik <strong>Tambah Peserta</strong> untuk mulai mendata kontribusi.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="bg-[#F0FDF4] border border-[#BBF7D0] rounded-lg p-3.5 space-y-2">
                  <p className="text-xs font-bold text-[#15803D]">
                    Sudah Lunas ({paidParticipants.length})
                  </p>
                  {paidParticipants.length === 0 ? (
                    <p className="text-xs text-[#5C6770]">Belum ada peserta lunas.</p>
                  ) : (
                    <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                      {paidParticipants.map((p) => (
                        <div
                          key={p.id}
                          className="flex items-center justify-between gap-2 text-xs bg-white border border-[#DCFCE7] rounded px-2.5 py-1.5"
                        >
                          <span className="font-medium text-[#182026] truncate">{p.displayName}</span>
                          <span className="font-mono tabular-nums font-semibold text-[#15803D] shrink-0">
                            {formatRupiah(p.confirmedPaid)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="bg-[#FFFBEB] border border-[#FDE68A] rounded-lg p-3.5 space-y-2">
                  <p className="text-xs font-bold text-[#B45309]">
                    Bayar Sebagian / Cicil ({partialParticipants.length})
                  </p>
                  {partialParticipants.length === 0 ? (
                    <p className="text-xs text-[#5C6770]">Tidak ada pembayaran sebagian.</p>
                  ) : (
                    <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                      {partialParticipants.map((p) => (
                        <div
                          key={p.id}
                          className="flex items-center justify-between gap-2 text-xs bg-white border border-[#FDE68A] rounded px-2.5 py-1.5"
                        >
                          <div className="min-w-0">
                            <p className="font-medium text-[#182026] truncate">{p.displayName}</p>
                            <p className="font-mono tabular-nums text-[10px] text-[#B45309]">
                              {formatRupiah(p.confirmedPaid)} / {formatRupiah(p.targetContribution)}
                            </p>
                          </div>
                          {canWriteAgendaFinance && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => openPaymentModal(p.id)}
                            >
                              Cicil
                            </Button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="bg-[#FAF9F6] border border-[#E4E2DC] rounded-lg p-3.5 space-y-2">
                  <p className="text-xs font-bold text-[#182026]">
                    Belum Membayar ({unpaidParticipants.length})
                  </p>
                  {unpaidParticipants.length === 0 ? (
                    <p className="text-xs text-[#15803D]">Seluruh peserta telah melakukan pembayaran.</p>
                  ) : (
                    <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                      {unpaidParticipants.map((p) => (
                        <div
                          key={p.id}
                          className="flex items-center justify-between gap-2 text-xs bg-white border border-[#E4E2DC] rounded px-2.5 py-1.5"
                        >
                          <div className="min-w-0">
                            <p className="font-medium text-[#182026] truncate">{p.displayName}</p>
                            <p className="font-mono tabular-nums text-[10px] text-[#5C6770]">
                              Target {formatRupiah(p.targetContribution)}
                            </p>
                          </div>
                          {canWriteAgendaFinance && (
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              onClick={() => openPaymentModal(p.id)}
                            >
                              Bayar
                            </Button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== TAB 2: PEMBAYARAN & KONTRIBUSI PESERTA ==================== */}
      {activeTab === 'pembayaran' && (
        <div className="space-y-4">
          <div className="bg-white border border-[#E4E2DC] rounded-lg p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-1">
              <SearchBar
                value={partSearch}
                onChange={setPartSearch}
                placeholder="Cari nama peserta..."
                className="sm:w-64"
              />
              <Select
                value={partStatusFilter}
                onChange={(e) => setPartStatusFilter(e.target.value)}
                className="sm:w-48"
              >
                <option value="semua">Semua Status Bayar</option>
                <option value="lunas">Lunas</option>
                <option value="sebagian">Sebagian</option>
                <option value="belum_bayar">Belum Bayar</option>
                <option value="dibatalkan">Dibatalkan</option>
              </Select>
            </div>

            {canWriteAgendaFinance && (
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" variant="outline" size="sm" onClick={openAddParticipantModal}>
                  <UserPlus className="w-3.5 h-3.5" />
                  Tambah Peserta
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={participants.length === 0}
                  onClick={() => openPaymentModal()}
                >
                  <Plus className="w-3.5 h-3.5" />
                  Catat Pembayaran
                </Button>
              </div>
            )}
          </div>

          {filteredParticipants.length === 0 ? (
            <EmptyState
              title="Belum ada peserta terdaftar"
              description="Tambahkan anggota dari database atau peserta tamu untuk mulai mencatat patungan agenda ini."
              actionLabel={canWriteAgendaFinance ? 'Tambah Peserta' : undefined}
              onAction={canWriteAgendaFinance ? openAddParticipantModal : undefined}
            />
          ) : (
            <div className="bg-white border border-[#E4E2DC] rounded-lg overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#E4E2DC] bg-[#FAF9F6] text-[11px] font-semibold text-[#5C6770]">
                      <th className="py-3 px-4 w-12">No</th>
                      <th className="py-3 px-4">Nama Peserta</th>
                      <th className="py-3 px-4 text-right">Target</th>
                      <th className="py-3 px-4 text-right">Total Bayar</th>
                      <th className="py-3 px-4">Tanggal Bayar</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4">Kehadiran</th>
                      <th className="py-3 px-4 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E4E2DC] text-sm">
                    {filteredParticipants.map((p, idx) => {
                      const pMeta = PAYMENT_STATUS_META[p.paymentStatus] || {
                        label: p.paymentStatus,
                        tone: 'neutral',
                      };
                      return (
                        <tr key={p.id} className="hover:bg-[#FAF9F6]">
                          <td className="py-3 px-4 font-mono text-xs text-[#5C6770]">{idx + 1}</td>
                          <td className="py-3 px-4">
                            <p className="font-semibold text-[#182026]">{p.displayName}</p>
                            <p className="text-[11px] text-[#5C6770]">
                              {p.memberCode ? `${p.memberCode} · ` : 'Peserta Eksternal · '}
                              {p.roleInActivity === 'panitia'
                                ? `Panitia${p.committeeRole ? ` (${p.committeeRole})` : ''}`
                                : 'Peserta'}
                            </p>
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-[#5C6770]">
                            {formatRupiah(p.targetContribution)}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <p className="font-mono tabular-nums font-semibold text-[#182026]">
                              {formatRupiah(p.confirmedPaid)}
                            </p>
                            {p.pendingPaid > 0 && (
                              <p className="font-mono text-[11px] text-[#B45309]">
                                +{formatRupiah(p.pendingPaid)} menunggu
                              </p>
                            )}
                          </td>
                          <td className="py-3 px-4 font-mono tabular-nums text-xs text-[#5C6770]">
                            {p.latestPaymentDate ? formatDateId(p.latestPaymentDate) : '-'}
                          </td>
                          <td className="py-3 px-4">
                            <StatusText tone={pMeta.tone}>{pMeta.label}</StatusText>
                          </td>
                          <td className="py-3 px-4">
                            {can('activities:write') ? (
                              <Select
                                value={p.registrationStatus}
                                onChange={(e) => handleAttendanceChange(p.id, e.target.value)}
                                className="w-28 h-8 text-xs"
                              >
                                <option value="terdaftar">Terdaftar</option>
                                <option value="hadir">Hadir</option>
                                <option value="izin">Izin</option>
                                <option value="tidak_hadir">Tidak Hadir</option>
                              </Select>
                            ) : (
                              <span className="text-xs text-[#5C6770]">{p.registrationStatus}</span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <div className="inline-flex items-center gap-1">
                              {canWriteAgendaFinance && p.paymentStatus !== 'lunas' && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="secondary"
                                  onClick={() => openPaymentModal(p.id)}
                                >
                                  Bayar
                                </Button>
                              )}
                              {bundle.canViewFinance && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() => setHistoryParticipantId(p.id)}
                                  title="Lihat & kelola riwayat pembayaran"
                                >
                                  <History className="w-3.5 h-3.5" />
                                  Cicilan ({p.payments.length})
                                </Button>
                              )}
                              {canManageParticipants && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => openEditParticipantModal(p)}
                                  title="Edit nama atau target patungan peserta"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </Button>
                              )}
                              {canManageParticipants && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => setDeleteParticipantTarget(p)}
                                  title="Hapus peserta dari agenda"
                                  className="text-[#B91C1C] hover:bg-[#FEE2E2]/50"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </Button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 3: PENGELUARAN AGENDA ==================== */}
      {activeTab === 'pengeluaran' && bundle.canViewFinance && (
        <div className="space-y-4">
          <div className="bg-white border border-[#E4E2DC] rounded-lg p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-semibold text-[#182026]">
                Pengeluaran & Penggunaan Dana Agenda
              </h3>
              <p className="text-xs text-[#5C6770] mt-0.5">
                Setiap pengeluaran di sini otomatis tersimpan sebagai transaksi keluar di Buku Kas Organisasi.
              </p>
            </div>
            {canWriteAgendaFinance && (
              <Button type="button" size="sm" onClick={openExpenseModal}>
                <Plus className="w-3.5 h-3.5" />
                Catat Pengeluaran
              </Button>
            )}
          </div>

          {expenseTransactions.length === 0 ? (
            <EmptyState
              title="Belum ada pengeluaran agenda"
              description="Catat setiap pembelian perlengkapan, konsumsi, atau operasional agenda agar sisa dana terpantau akurat."
              actionLabel={canWriteAgendaFinance ? 'Catat Pengeluaran Pertama' : undefined}
              onAction={canWriteAgendaFinance ? openExpenseModal : undefined}
            />
          ) : (
            <div className="bg-white border border-[#E4E2DC] rounded-lg overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#E4E2DC] bg-[#FAF9F6] text-[11px] font-semibold text-[#5C6770]">
                      <th className="py-3 px-4">Tanggal & Kode</th>
                      <th className="py-3 px-4">Keperluan & Keterangan</th>
                      <th className="py-3 px-4">Kategori & PJ</th>
                      <th className="py-3 px-4 text-right">Nominal</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E4E2DC] text-sm">
                    {expenseTransactions.map((exp) => (
                      <tr key={exp.id} className="hover:bg-[#FAF9F6]">
                        <td className="py-3 px-4">
                          <p className="font-mono text-xs font-semibold text-[#182026]">{exp.txCode}</p>
                          <p className="font-mono tabular-nums text-xs text-[#5C6770]">
                            {formatDateId(exp.txDate)}
                          </p>
                        </td>
                        <td className="py-3 px-4 max-w-md">
                          <p className="font-semibold text-[#182026]">{exp.sourceOrTarget}</p>
                          <p className="text-xs text-[#5C6770] mt-0.5">{exp.description}</p>
                          {exp.receiptUrl && (
                            <a
                              href={exp.receiptUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] text-[#A91D22] hover:underline mt-1"
                            >
                              <FileText className="w-3 h-3" />
                              Lihat Struk / Bukti
                            </a>
                          )}
                        </td>
                        <td className="py-3 px-4 text-xs text-[#5C6770]">
                          <p className="font-medium text-[#182026]">{exp.category}</p>
                          <p>PJ: {exp.picName || '-'}</p>
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-[#B91C1C]">
                          -{formatRupiah(exp.amount)}
                        </td>
                        <td className="py-3 px-4">
                          <StatusText
                            tone={
                              exp.status === 'disetujui'
                                ? 'success'
                                : exp.status === 'menunggu'
                                  ? 'warning'
                                  : 'danger'
                            }
                          >
                            {exp.status === 'disetujui'
                              ? 'Disetujui'
                              : exp.status === 'menunggu'
                                ? 'Menunggu'
                                : 'Ditolak'}
                          </StatusText>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-1">
                            {can('finance:approve') && exp.status === 'menunggu' && (
                              <Button
                                type="button"
                                size="sm"
                                variant="secondary"
                                onClick={() => handleApproveTx(exp.id, 'disetujui')}
                              >
                                <Check className="w-3.5 h-3.5" />
                              </Button>
                            )}
                            {can('finance:correct') && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => openCorrectionModal(exp, false)}
                              >
                                Edit
                              </Button>
                            )}
                            {(can('finance:correct') || (exp.status !== 'disetujui' && canWriteAgendaFinance)) && (
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => setDeleteTxTarget(exp)}
                                title="Hapus pencatatan pengeluaran"
                                className="text-[#B91C1C] hover:bg-[#FEE2E2]/50"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 4: ANALITIK PEMBAYARAN & KEUANGAN ==================== */}
      {activeTab === 'analitik' && bundle.canViewFinance && (
        <div className="space-y-5">
          {/* Status Distribution Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-[#E4E2DC] rounded-lg p-4">
              <p className="text-xs text-[#5C6770]">Sudah Lunas</p>
              <p className="font-mono tabular-nums text-2xl font-bold text-[#15803D] mt-1">
                {analytics.lunasCount} orang
              </p>
              <p className="text-[11px] text-[#5C6770] mt-0.5">{analytics.lunasPercentage}% dari peserta</p>
            </div>
            <div className="bg-white border border-[#E4E2DC] rounded-lg p-4">
              <p className="text-xs text-[#5C6770]">Pembayaran Sebagian</p>
              <p className="font-mono tabular-nums text-2xl font-bold text-[#B45309] mt-1">
                {analytics.sebagianCount} orang
              </p>
              <p className="text-[11px] text-[#5C6770] mt-0.5">Masih memiliki cicilan sisa</p>
            </div>
            <div className="bg-white border border-[#E4E2DC] rounded-lg p-4">
              <p className="text-xs text-[#5C6770]">Belum Membayar</p>
              <p className="font-mono tabular-nums text-2xl font-bold text-[#182026] mt-1">
                {analytics.belumBayarCount} orang
              </p>
              <p className="text-[11px] text-[#5C6770] mt-0.5">Menunggu pembayaran masuk</p>
            </div>
            <div className="bg-white border border-[#E4E2DC] rounded-lg p-4">
              <p className="text-xs text-[#5C6770]">Rata-Rata Pembayaran</p>
              <p className="font-mono tabular-nums text-xl font-bold text-[#182026] mt-1">
                {formatRupiah(analytics.averagePayment)}
              </p>
              <p className="text-[11px] text-[#5C6770] mt-0.5">
                Dari {analytics.paymentCount} transaksi masuk
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Timeline Chart */}
            <div className="lg:col-span-7 bg-white border border-[#E4E2DC] rounded-lg p-5 space-y-4">
              <div>
                <h3 className="font-display text-base font-semibold text-[#182026]">
                  Perkembangan Dana Terkumpul vs Pengeluaran
                </h3>
                <p className="text-xs text-[#5C6770]">
                  Akumulasi pemasukan patungan dan pengeluaran disetujui berdasarkan tanggal transaksi
                </p>
              </div>
              {analytics.timeline.length === 0 ? (
                <p className="text-xs text-[#5C6770] py-8 text-center">
                  Belum ada data transaksi untuk ditampilkan pada grafik.
                </p>
              ) : (
                <div className="space-y-3">
                  {analytics.timeline.map((pt) => (
                    <div key={pt.date} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-mono text-[#5C6770]">{formatDateId(pt.date)}</span>
                        <span className="font-mono tabular-nums text-[#182026]">
                          Masuk {formatRupiah(pt.cumulativeIncome)} · Keluar {formatRupiah(pt.cumulativeExpense)}
                        </span>
                      </div>
                      <div className="space-y-1">
                        <div className="w-full h-2.5 bg-[#EFECE5] rounded overflow-hidden">
                          <div
                            className="h-full bg-[#15803D]"
                            style={{ width: `${Math.round((pt.cumulativeIncome / maxTimelineVal) * 100)}%` }}
                          />
                        </div>
                        <div className="w-full h-2 bg-[#EFECE5] rounded overflow-hidden">
                          <div
                            className="h-full bg-[#B91C1C]"
                            style={{ width: `${Math.round((pt.cumulativeExpense / maxTimelineVal) * 100)}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                  <div className="flex items-center gap-4 text-[11px] text-[#5C6770] pt-2">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-sm bg-[#15803D] inline-block" />
                      Akumulasi Pemasukan
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-sm bg-[#B91C1C] inline-block" />
                      Akumulasi Pengeluaran
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Expense Breakdown by Category — Interactive Donut */}
            <div className="lg:col-span-5">
              <DonutChart
                title="Komposisi Pengeluaran per Kategori"
                subtitle="Distribusi penggunaan dana agenda (disetujui & menunggu)"
                slices={expenseSlices}
                centerLabel="Total Belanja"
                emptyText="Belum ada pengeluaran yang tercatat pada agenda ini."
              />
            </div>
          </div>

          {/* Revision & Audit Trail */}
          <div className="bg-white border border-[#E4E2DC] rounded-lg p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-[#182026]">
                Riwayat Pencatatan & Koreksi Transaksi (Audit Trail)
              </h3>
              <span className="text-xs text-[#5C6770] font-mono">{revisions.length} catatan</span>
            </div>
            {revisions.length === 0 ? (
              <p className="text-xs text-[#5C6770]">Belum ada riwayat perubahan transaksi.</p>
            ) : (
              <div className="divide-y divide-[#E4E2DC]">
                {revisions.slice(0, 12).map((rev) => (
                  <div key={rev.id} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                    <div>
                      <p className="font-semibold text-[#182026]">
                        {rev.changedByName} ·{' '}
                        <span className="uppercase text-[#A91D22]">{rev.actionType}</span>
                      </p>
                      <p className="text-[#5C6770] mt-0.5">{rev.reason}</p>
                    </div>
                    <div className="text-left sm:text-right font-mono text-[11px] text-[#5C6770]">
                      {rev.previousAmount !== null && rev.newAmount !== null ? (
                        <p className="text-[#182026]">
                          {formatRupiah(rev.previousAmount)} → {formatRupiah(rev.newAmount)}
                        </p>
                      ) : rev.newAmount !== null ? (
                        <p className="text-[#182026]">{formatRupiah(rev.newAmount)}</p>
                      ) : null}
                      <p>{formatDateTimeId(rev.createdAt)}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== TAB 5: DOKUMENTASI ==================== */}
      {activeTab === 'dokumentasi' && (
        <div className="space-y-4">
          <div className="bg-white border border-[#E4E2DC] rounded-lg p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-semibold text-[#182026]">
                Dokumentasi Foto & Video Kegiatan
              </h3>
              <p className="text-xs text-[#5C6770]">
                Unggah foto atau video dokumentasi agenda ini untuk dilihat dan diputar langsung di website.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {can('docs:write') && (
                <Button type="button" size="sm" onClick={() => setAlbumOpen(true)}>
                  <Plus className="w-3.5 h-3.5" />
                  Tambah Album Dokumentasi
                </Button>
              )}
            </div>
          </div>

          {albums.length === 0 ? (
            <EmptyState
              title="Belum ada album dokumentasi"
              description="Tambahkan album dokumentasi untuk mengarsipkan foto dan video kegiatan ini."
              actionLabel={can('docs:write') ? 'Buat Album Dokumentasi' : undefined}
              onAction={can('docs:write') ? () => setAlbumOpen(true) : undefined}
            />
          ) : (
            <div className="space-y-4">
              {albums.map((alb) => (
                <div key={alb.id} className="bg-white border border-[#E4E2DC] rounded-lg overflow-hidden">
                  <div className="p-4 border-b border-[#E4E2DC] flex flex-col md:flex-row md:items-center justify-between gap-3 bg-[#FAF9F6]">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[#5C6770]">
                        <span className="font-mono">{formatDateId(alb.eventDate)}</span>
                        <span>·</span>
                        <span className="font-mono font-semibold text-[#182026]">
                          {alb.photos.length} media
                        </span>
                        {alb.driveFolderUrl && (
                          <a
                            href={alb.driveFolderUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[#15803D] hover:underline font-medium"
                          >
                            <FolderOpen className="w-3.5 h-3.5" />
                            Folder Drive Agenda
                          </a>
                        )}
                      </div>
                      <h4 className="font-display text-sm md:text-base font-bold text-[#182026] mt-0.5">
                        {alb.title}
                      </h4>
                      <p className="text-xs text-[#5C6770] mt-0.5">{alb.description}</p>
                    </div>

                    {can('docs:write') && (
                      <label className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-md bg-[#A91D22] text-white text-xs font-semibold cursor-pointer hover:bg-[#8A161A] transition-colors shrink-0">
                        {uploadingAlbumId === alb.id ? (
                          <span className="inline-flex items-center gap-1" aria-hidden="true">
                            <span className="w-1.5 h-1.5 rounded-full bg-current animate-pulse" />
                            <span className="w-1.5 h-1.5 rounded-full bg-current animate-pulse [animation-delay:150ms]" />
                            <span className="w-1.5 h-1.5 rounded-full bg-current animate-pulse [animation-delay:300ms]" />
                          </span>
                        ) : (
                          <Upload className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {uploadingAlbumId === alb.id
                            ? 'Mengunggah...'
                            : 'Unggah Foto / Video'}
                        </span>
                        <input
                          type="file"
                          multiple
                          accept="image/*,video/mp4,video/webm,video/quicktime"
                          disabled={uploadingAlbumId !== null}
                          onChange={(e) => handleAlbumMediaUpload(alb, e)}
                          className="sr-only"
                        />
                      </label>
                    )}
                  </div>

                  {uploadingAlbumId === alb.id && uploadProgress !== null && (
                    <div className="px-4 py-3 bg-[#FFFBEB] border-b border-[#FDE68A] space-y-1.5">
                      <div className="flex items-center justify-between text-xs text-[#92400E]">
                        <span className="font-medium truncate">{uploadStatusText}</span>
                        <span className="font-mono font-bold">{uploadProgress}%</span>
                      </div>
                      <div className="w-full h-2 bg-[#FDE68A] rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[#A91D22] transition-all duration-200"
                          style={{ width: `${uploadProgress}%` }}
                        />
                      </div>
                    </div>
                  )}

                  <div className="p-4">
                    {alb.photos.length === 0 ? (
                      <p className="text-xs text-[#5C6770] py-6 text-center">
                        Belum ada foto atau video dalam album ini. Klik{' '}
                        <strong>Unggah Foto / Video</strong> untuk menambahkan dokumentasi.
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                        {alb.photos.map((ph) => (
                          <MediaThumbnailCard
                            key={ph.id}
                            item={ph}
                            onOpen={setPreviewMedia}
                            canDelete={can('docs:write')}
                            onDelete={setDeleteMediaTarget}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 6: LAPORAN ==================== */}
      {activeTab === 'laporan' && bundle.canViewFinance && (
        <div className="bg-white border border-[#E4E2DC] rounded-lg p-5 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#E4E2DC]">
            <div>
              <h3 className="font-display text-base font-bold text-[#182026]">
                Rekap & Laporan Resmi Agenda
              </h3>
              <p className="text-xs text-[#5C6770]">
                Data berasal langsung dari transaksi terverifikasi di basis data organisasi.
              </p>
            </div>
            {can('finance:export') && (
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" size="sm" onClick={handleExportAgendaExcel}>
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  Ekspor Excel
                </Button>
                <Button type="button" size="sm" onClick={handleExportAgendaPDF}>
                  <Download className="w-3.5 h-3.5" />
                  Unduh PDF Laporan
                </Button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
            <div className="p-4 rounded-lg bg-[#FAF9F6] border border-[#E4E2DC]">
              <p className="text-xs text-[#5C6770]">Total Pemasukan Patungan</p>
              <p className="font-mono tabular-nums text-lg font-bold text-[#15803D] mt-1">
                {formatRupiah(analytics.totalIncome)}
              </p>
            </div>
            <div className="p-4 rounded-lg bg-[#FAF9F6] border border-[#E4E2DC]">
              <p className="text-xs text-[#5C6770]">Total Pengeluaran Agenda</p>
              <p className="font-mono tabular-nums text-lg font-bold text-[#B91C1C] mt-1">
                {formatRupiah(analytics.totalExpense)}
              </p>
            </div>
            <div className="p-4 rounded-lg bg-[#FAF9F6] border border-[#E4E2DC]">
              <p className="text-xs text-[#5C6770]">Sisa Dana Akhir</p>
              <p className="font-mono tabular-nums text-lg font-bold text-[#182026] mt-1">
                {formatRupiah(analytics.remainingBalance)}
              </p>
            </div>
          </div>

          {activity.reportSummary && (
            <div className="p-4 rounded-lg bg-[#F7F6F2] border border-[#E4E2DC] space-y-1">
              <p className="text-xs font-semibold text-[#182026]">Catatan Laporan Pelaksanaan</p>
              <p className="text-sm text-[#5C6770] whitespace-pre-line">{activity.reportSummary}</p>
              {activity.completedAt && (
                <p className="text-[11px] text-[#5C6770] pt-1 font-mono">
                  Diselesaikan & dikunci pada {formatDateTimeId(activity.completedAt)}
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {/* ==================== MODAL: TAMBAH PESERTA ==================== */}
      <Modal
        open={addPartOpen}
        onClose={() => setAddPartOpen(false)}
        title="Tambah Peserta Patungan Agenda"
      >
        <form onSubmit={handleAddParticipants} className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setAddPartMode('member')}
              className={`h-9 rounded-md border text-xs font-semibold cursor-pointer ${
                addPartMode === 'member'
                  ? 'bg-[#1E3A34] text-white border-[#1E3A34]'
                  : 'bg-white text-[#182026] border-[#E4E2DC]'
              }`}
            >
              Pilih Anggota Terdaftar
            </button>
            <button
              type="button"
              onClick={() => setAddPartMode('guest')}
              className={`h-9 rounded-md border text-xs font-semibold cursor-pointer ${
                addPartMode === 'guest'
                  ? 'bg-[#1E3A34] text-white border-[#1E3A34]'
                  : 'bg-white text-[#182026] border-[#E4E2DC]'
              }`}
            >
              Peserta Belum Terdaftar (Tamu)
            </button>
          </div>

          {addPartMode === 'member' ? (
            <FormField label={`Pilih Anggota (${selectedMemberIds.length} dipilih)`} required>
              {members.length > 0 && (
                <Input
                  value={memberSearch}
                  onChange={(e) => setMemberSearch(e.target.value)}
                  placeholder="Cari nama anggota..."
                  className="mb-2"
                />
              )}
              <div className="max-h-48 overflow-y-auto border border-[#E4E2DC] rounded-md divide-y divide-[#E4E2DC]">
                {availableMembers.length === 0 ? (
                  <p className="p-3 text-xs text-[#5C6770]">
                    {memberSearch.trim()
                      ? 'Tidak ada nama anggota yang cocok dengan pencarian.'
                      : 'Seluruh anggota database sudah ditambahkan.'}
                  </p>
                ) : (
                  availableMembers.map((m) => {
                    const checked = selectedMemberIds.includes(m.id);
                    return (
                      <label
                        key={m.id}
                        className="flex items-center gap-2.5 px-3 py-2 text-xs cursor-pointer hover:bg-[#FAF9F6]"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            if (e.target.checked) setSelectedMemberIds([...selectedMemberIds, m.id]);
                            else setSelectedMemberIds(selectedMemberIds.filter((id) => id !== m.id));
                          }}
                        />
                        <span className="font-medium text-[#182026]">{m.fullName}</span>
                        <span className="font-mono text-[#5C6770] ml-auto">{m.memberCode}</span>
                      </label>
                    );
                  })
                )}
              </div>
            </FormField>
          ) : (
            <FormField label="Nama Lengkap Peserta Tamu" required>
              <Input
                required
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                placeholder="Contoh: Dimas Saputra"
              />
            </FormField>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Peran dalam Agenda">
              <Select
                value={partRole}
                onChange={(e) => setPartRole(e.target.value as 'peserta' | 'panitia')}
              >
                <option value="peserta">Peserta</option>
                <option value="panitia">Panitia</option>
              </Select>
            </FormField>
            <FormField label="Target Patungan (Rp)" required>
              <Input
                type="number"
                min={0}
                required
                value={targetContribInput}
                onChange={(e) => setTargetContribInput(e.target.value)}
                className="font-mono"
              />
            </FormField>
          </div>

          {partRole === 'panitia' && (
            <FormField label="Jabatan Panitia">
              <Input
                value={committeeRole}
                onChange={(e) => setCommitteeRole(e.target.value)}
                placeholder="Contoh: Sie Konsumsi"
              />
            </FormField>
          )}

          <div className="flex justify-end gap-2 pt-3 border-t border-[#E4E2DC]">
            <Button type="button" variant="outline" onClick={() => setAddPartOpen(false)}>
              Batal
            </Button>
            <Button
              type="submit"
              loading={savingPart}
              disabled={addPartMode === 'member' ? selectedMemberIds.length === 0 : !guestName.trim()}
            >
              Simpan Peserta
            </Button>
          </div>
        </form>
      </Modal>

      {/* ==================== MODAL: CATAT PEMBAYARAN / CICILAN ==================== */}
      <Modal
        open={payOpen}
        onClose={() => setPayOpen(false)}
        title="Catat Pembayaran Patungan Peserta"
      >
        <form onSubmit={handleSavePayment} className="space-y-4">
          <FormField label="Pilih Peserta" required>
            <Select
              required
              value={payParticipantId}
              onChange={(e) => {
                const pid = e.target.value;
                setPayParticipantId(pid);
                const found = participants.find((p) => String(p.id) === pid);
                if (found) {
                  const nextAmt =
                    found.remainingToPay > 0 ? found.remainingToPay : found.targetContribution;
                  if (nextAmt > 0) setPayAmount(String(nextAmt));
                }
              }}
            >
              {participants.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.displayName} — Terbayar {formatRupiah(p.confirmedPaid)} /{' '}
                  {formatRupiah(p.targetContribution)}
                </option>
              ))}
            </Select>
          </FormField>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Nominal Pembayaran (Rp)" required>
              <Input
                type="number"
                min={100}
                required
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                className="font-mono"
              />
            </FormField>
            <FormField label="Tanggal Pembayaran (WIB)" required>
              <Input
                type="date"
                required
                value={payDate}
                onChange={(e) => setPayDate(e.target.value)}
              />
            </FormField>
          </div>

          <FormField label="Metode Pembayaran" required>
            <Select
              value={payMethod}
              onChange={(e) =>
                setPayMethod(e.target.value as 'Tunai' | 'Transfer Bank' | 'QRIS' | 'E-Wallet')
              }
            >
              <option value="Tunai">Tunai</option>
              <option value="Transfer Bank">Transfer Bank</option>
              <option value="QRIS">QRIS</option>
              <option value="E-Wallet">E-Wallet</option>
            </Select>
          </FormField>

          <FormField label="Keterangan (opsional)">
            <Input
              value={payDesc}
              onChange={(e) => setPayDesc(e.target.value)}
              placeholder="Contoh: Pembayaran tahap 1 / cicilan patungan"
            />
          </FormField>

          <FormField label="Bukti Pembayaran (Foto / PDF)">
            <FileUploader
              label="Unggah Bukti Transfer / Kwitansi"
              currentUrl={payReceipt}
              onUploaded={setPayReceipt}
            />
          </FormField>

          {can('finance:approve') && (
            <label className="flex items-center gap-2 text-xs text-[#182026] cursor-pointer">
              <input
                type="checkbox"
                checked={payAutoApprove}
                onChange={(e) => setPayAutoApprove(e.target.checked)}
              />
              <span>Langsung konfirmasi masuk ke Saldo Kas & status peserta</span>
            </label>
          )}

          <div className="flex justify-end gap-2 pt-3 border-t border-[#E4E2DC]">
            <Button type="button" variant="outline" onClick={() => setPayOpen(false)}>
              Batal
            </Button>
            <Button type="submit" loading={savingPay}>
              Simpan Pembayaran
            </Button>
          </div>
        </form>
      </Modal>

      {/* ==================== MODAL: RIWAYAT CICILAN PESERTA ==================== */}
      <Modal
        open={Boolean(historyParticipant)}
        onClose={() => setHistoryParticipantId(null)}
        title={`Riwayat Pembayaran: ${historyParticipant?.displayName || ''}`}
        subtitle={
          historyParticipant
            ? `Terbayar ${formatRupiah(historyParticipant.confirmedPaid)} dari target ${formatRupiah(historyParticipant.targetContribution)}`
            : ''
        }
      >
        {historyParticipant && (
          <div className="space-y-4">
            {historyParticipant.payments.length === 0 ? (
              <p className="text-xs text-[#5C6770]">Belum ada transaksi pembayaran tercatat.</p>
            ) : (
              <div className="divide-y divide-[#E4E2DC] border border-[#E4E2DC] rounded-lg">
                {historyParticipant.payments.map((tx) => (
                  <div key={tx.id} className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                    <div>
                      <p className="font-mono font-semibold text-[#182026]">
                        {tx.txCode} · {formatDateId(tx.txDate)}
                      </p>
                      <p className="text-[#5C6770] mt-0.5">
                        {tx.paymentMethod} · {tx.description}
                      </p>
                      {tx.receiptUrl && (
                        <a
                          href={tx.receiptUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[#A91D22] hover:underline inline-block mt-1"
                        >
                          Lihat Bukti Pembayaran
                        </a>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono tabular-nums font-bold text-[#15803D]">
                        {formatRupiah(tx.amount)}
                      </span>
                      <StatusText
                        tone={
                          tx.status === 'disetujui'
                            ? 'success'
                            : tx.status === 'menunggu'
                              ? 'warning'
                              : 'danger'
                        }
                      >
                        {tx.status}
                      </StatusText>
                      {can('finance:correct') && tx.status !== 'ditolak' && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => openCorrectionModal(tx, false)}
                        >
                          Edit
                        </Button>
                      )}
                      {(can('finance:correct') || (tx.status !== 'disetujui' && canWriteAgendaFinance)) && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => setDeleteTxTarget(tx)}
                          title="Hapus pencatatan pembayaran ini"
                          className="text-[#B91C1C] hover:bg-[#FEE2E2]/50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
            <div className="flex justify-end gap-2">
              {canWriteAgendaFinance && historyParticipant.paymentStatus !== 'lunas' && (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    const pid = historyParticipant.id;
                    setHistoryParticipantId(null);
                    openPaymentModal(pid);
                  }}
                >
                  Tambah Pembayaran / Cicilan
                </Button>
              )}
              <Button type="button" size="sm" variant="outline" onClick={() => setHistoryParticipantId(null)}>
                Tutup
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* ==================== MODAL: CATAT PENGELUARAN AGENDA ==================== */}
      <Modal open={expOpen} onClose={() => setExpOpen(false)} title="Catat Pengeluaran Agenda">
        <form onSubmit={handleSaveExpense} className="space-y-4">
          <FormField label="Nama Barang / Keperluan" required>
            <Input
              required
              value={expName}
              onChange={(e) => setExpName(e.target.value)}
              placeholder="Contoh: Daging Sapi / Arang / Air Mineral"
            />
          </FormField>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Kategori Pengeluaran" required>
              <Select value={expCategory} onChange={(e) => setExpCategory(e.target.value)}>
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField label="Nominal (Rp)" required>
              <Input
                type="number"
                min={100}
                required
                value={expAmount}
                onChange={(e) => setExpAmount(e.target.value)}
                className="font-mono"
                placeholder="250000"
              />
            </FormField>
            <FormField label="Tanggal Transaksi (WIB)" required>
              <Input
                type="date"
                required
                value={expDate}
                onChange={(e) => setExpDate(e.target.value)}
              />
            </FormField>
            <FormField label="Penanggung Jawab" required>
              <Input
                required
                value={expPic}
                onChange={(e) => setExpPic(e.target.value)}
                placeholder="Nama penanggung jawab pembelian"
              />
            </FormField>
          </div>

          <FormField label="Metode Pembayaran">
            <Select
              value={expMethod}
              onChange={(e) =>
                setExpMethod(e.target.value as 'Tunai' | 'Transfer Bank' | 'QRIS' | 'E-Wallet')
              }
            >
              <option value="Tunai">Tunai</option>
              <option value="Transfer Bank">Transfer Bank</option>
              <option value="QRIS">QRIS</option>
              <option value="E-Wallet">E-Wallet</option>
            </Select>
          </FormField>

          <FormField label="Keterangan Pengeluaran" required>
            <Textarea
              required
              rows={2}
              value={expDesc}
              onChange={(e) => setExpDesc(e.target.value)}
              placeholder="Contoh: Pembelian bahan untuk kegiatan bakar-bakar bersama"
            />
          </FormField>

          <FormField label="Bukti Pembayaran / Foto Struk">
            <FileUploader
              label="Unggah Foto Struk / Nota"
              currentUrl={expReceipt}
              onUploaded={setExpReceipt}
            />
          </FormField>

          {can('finance:approve') && (
            <label className="flex items-center gap-2 text-xs text-[#182026] cursor-pointer">
              <input
                type="checkbox"
                checked={expAutoApprove}
                onChange={(e) => setExpAutoApprove(e.target.checked)}
              />
              <span>Langsung setujui & potong dari Saldo Kas Organisasi</span>
            </label>
          )}

          <div className="flex justify-end gap-2 pt-3 border-t border-[#E4E2DC]">
            <Button type="button" variant="outline" onClick={() => setExpOpen(false)}>
              Batal
            </Button>
            <Button type="submit" loading={savingExp}>
              Simpan Pengeluaran
            </Button>
          </div>
        </form>
      </Modal>

      {/* ==================== MODAL: KOREKSI TRANSAKSI (AUDIT TRAIL) ==================== */}
      <Modal
        open={Boolean(correctTx)}
        onClose={() => setCorrectTx(null)}
        title={`Koreksi Transaksi ${correctTx?.txCode || ''}`}
        subtitle="Seluruh perubahan dicatat permanen pada riwayat audit."
      >
        {correctTx && (
          <form onSubmit={handleSaveCorrection} className="space-y-4">
            <FormField label={correctTx.type === 'pemasukan' ? 'Nama Peserta Pembayar' : 'Nama Keperluan / Barang'} required>
              <Input
                required
                minLength={2}
                disabled={correctCancel}
                value={correctSource}
                onChange={(e) => setCorrectSource(e.target.value)}
              />
            </FormField>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <FormField label="Nominal Baru (Rp)" required>
                <Input
                  type="number"
                  min={100}
                  required
                  disabled={correctCancel}
                  value={correctAmount}
                  onChange={(e) => setCorrectAmount(e.target.value)}
                  className="font-mono"
                />
              </FormField>
              <FormField label="Tanggal Transaksi (WIB)" required>
                <Input
                  type="date"
                  required
                  disabled={correctCancel}
                  value={correctDate}
                  onChange={(e) => setCorrectDate(e.target.value)}
                />
              </FormField>
            </div>

            <FormField label="Metode Pembayaran">
              <Select
                disabled={correctCancel}
                value={correctMethod}
                onChange={(e) =>
                  setCorrectMethod(e.target.value as 'Tunai' | 'Transfer Bank' | 'QRIS' | 'E-Wallet')
                }
              >
                <option value="Tunai">Tunai</option>
                <option value="Transfer Bank">Transfer Bank</option>
                <option value="QRIS">QRIS</option>
                <option value="E-Wallet">E-Wallet</option>
              </Select>
            </FormField>

            <FormField label="Keterangan" required>
              <Textarea
                rows={2}
                required
                disabled={correctCancel}
                value={correctDesc}
                onChange={(e) => setCorrectDesc(e.target.value)}
              />
            </FormField>

            <label className="flex items-center gap-2 text-xs text-[#B91C1C] font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={correctCancel}
                onChange={(e) => setCorrectCancel(e.target.checked)}
              />
              <span>Batalkan transaksi ini (status menjadi Ditolak / Dibatalkan)</span>
            </label>

            <FormField label="Alasan Koreksi / Pembatalan" required>
              <Textarea
                rows={2}
                required
                minLength={2}
                value={correctReason}
                onChange={(e) => setCorrectReason(e.target.value)}
                placeholder="Contoh: Penyesuaian nominal atau perbaikan salah ketik nama"
              />
            </FormField>

            <div className="flex justify-end gap-2 pt-3 border-t border-[#E4E2DC]">
              <Button type="button" variant="outline" onClick={() => setCorrectTx(null)}>
                Batal
              </Button>
              <Button type="submit" variant={correctCancel ? 'danger' : 'primary'} loading={savingCorrect}>
                {correctCancel ? 'Batalkan Transaksi' : 'Simpan Koreksi'}
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* ==================== MODAL: SELESAIKAN AGENDA ==================== */}
      <Modal
        open={completeOpen}
        onClose={() => setCompleteOpen(false)}
        title="Konfirmasi Penyelesaian Agenda"
        subtitle={activity.title}
      >
        <div className="space-y-4">
          <div className="bg-[#FAF9F6] border border-[#E4E2DC] rounded-lg p-4 space-y-2 text-xs">
            <div className="flex justify-between">
              <span className="text-[#5C6770]">Total Pemasukan Patungan</span>
              <span className="font-mono font-bold text-[#15803D]">+{formatRupiah(analytics.totalIncome)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#5C6770]">Total Pengeluaran Agenda</span>
              <span className="font-mono font-bold text-[#B91C1C]">-{formatRupiah(analytics.totalExpense)}</span>
            </div>
            <div className="flex justify-between pt-2 border-t border-[#E4E2DC] text-sm">
              <span className="font-semibold text-[#182026]">Sisa Dana Agenda</span>
              <span className="font-mono font-bold text-[#182026]">
                {formatRupiah(analytics.remainingBalance)}
              </span>
            </div>
            <div className="flex justify-between pt-1">
              <span className="text-[#5C6770]">Status Peserta</span>
              <span className="font-mono text-[#182026]">
                {analytics.lunasCount} Lunas · {analytics.sebagianCount} Sebagian · {analytics.belumBayarCount}{' '}
                Belum Bayar
              </span>
            </div>
          </div>

          <p className="text-xs text-[#5C6770] leading-relaxed">
            Setelah diselesaikan, status agenda berubah menjadi <strong>Selesai</strong>, laporan akhir disimpan,
            dan seluruh transaksi terkait akan dikunci (koreksi selanjutnya hanya dapat dilakukan oleh peran
            berwenang dengan alasan audit).
          </p>

          <FormField label="Ringkasan Laporan Akhir Kegiatan (Opsional)">
            <Textarea
              rows={3}
              value={completeSummary}
              onChange={(e) => setCompleteSummary(e.target.value)}
              placeholder="Catatan evaluasi pelaksanaan, jumlah hadir, dan keterangan sisa dana..."
            />
          </FormField>

          <div className="flex justify-end gap-2 pt-3 border-t border-[#E4E2DC]">
            <Button type="button" variant="outline" onClick={() => setCompleteOpen(false)}>
              Batal
            </Button>
            <Button type="button" loading={completing} onClick={handleCompleteAgenda}>
              Konfirmasi & Selesaikan Agenda
            </Button>
          </div>
        </div>
      </Modal>

      {/* ==================== MODAL: TAMBAH ALBUM DOKUMENTASI ==================== */}
      <Modal
        open={albumOpen}
        onClose={() => setAlbumOpen(false)}
        title="Tambah Album Dokumentasi Agenda"
      >
        <form onSubmit={handleCreateLinkedAlbum} className="space-y-4">
          <FormField label="Judul Album" required>
            <Input
              required
              minLength={2}
              value={albumTitle}
              onChange={(e) => setAlbumTitle(e.target.value)}
              placeholder={`Dokumentasi ${activity.title}`}
            />
          </FormField>
          <FormField label="Keterangan Singkat">
            <Textarea
              rows={2}
              value={albumDesc}
              onChange={(e) => setAlbumDesc(e.target.value)}
              placeholder="Opsional..."
            />
          </FormField>
          <FormField label="Foto Sampul Album">
            <FileUploader
              label="Unggah Foto Kegiatan"
              accept="image/jpeg,image/png,image/webp"
              currentUrl={albumCover}
              onUploaded={setAlbumCover}
            />
          </FormField>
          <div className="flex justify-end gap-2 pt-3 border-t border-[#E4E2DC]">
            <Button type="button" variant="outline" onClick={() => setAlbumOpen(false)}>
              Batal
            </Button>
            <Button type="submit" loading={savingAlbum}>
              Simpan Album
            </Button>
          </div>
        </form>
      </Modal>

      <MediaLightboxModal item={previewMedia} onClose={() => setPreviewMedia(null)} />

      <ConfirmDialog
        open={Boolean(deleteMediaTarget)}
        onClose={() => setDeleteMediaTarget(null)}
        onConfirm={handleDeleteMedia}
        title="Hapus Media Dokumentasi"
        message={`Hapus "${deleteMediaTarget?.caption}" dari album dokumentasi agenda ini?`}
      />

      {/* ==================== MODAL: EDIT DATA PESERTA ==================== */}
      <Modal
        open={Boolean(editParticipant)}
        onClose={() => setEditParticipant(null)}
        title="Edit Data Peserta Patungan"
        subtitle={
          editParticipant?.memberId
            ? 'Perubahan nama juga akan memperbarui nama anggota terkait & catatan pembayaran.'
            : 'Perubahan nama otomatis memperbarui seluruh catatan pembayaran peserta ini.'
        }
      >
        {editParticipant && (
          <form onSubmit={handleSaveEditParticipant} className="space-y-4">
            <FormField label="Nama Peserta" required>
              <Input
                required
                minLength={2}
                value={editPartName}
                onChange={(e) => setEditPartName(e.target.value)}
              />
            </FormField>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <FormField label="Peran dalam Agenda">
                <Select
                  value={editPartRole}
                  onChange={(e) => setEditPartRole(e.target.value as 'peserta' | 'panitia')}
                >
                  <option value="peserta">Peserta</option>
                  <option value="panitia">Panitia</option>
                </Select>
              </FormField>
              <FormField label="Target Patungan (Rp)" required>
                <Input
                  type="number"
                  min={0}
                  required
                  value={editPartTarget}
                  onChange={(e) => setEditPartTarget(e.target.value)}
                  className="font-mono"
                />
              </FormField>
            </div>
            {editPartRole === 'panitia' && (
              <FormField label="Jabatan Panitia">
                <Input
                  value={editPartCommittee}
                  onChange={(e) => setEditPartCommittee(e.target.value)}
                  placeholder="Contoh: Sie Konsumsi"
                />
              </FormField>
            )}
            <div className="flex justify-end gap-2 pt-3 border-t border-[#E4E2DC]">
              <Button type="button" variant="outline" onClick={() => setEditParticipant(null)}>
                Batal
              </Button>
              <Button type="submit" loading={savingEditPart}>
                Simpan Perubahan
              </Button>
            </div>
          </form>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteParticipantTarget)}
        onClose={() => setDeleteParticipantTarget(null)}
        onConfirm={handleDeleteParticipant}
        title="Hapus Peserta dari Agenda"
        message={
          deleteParticipantTarget && deleteParticipantTarget.payments.length > 0
            ? `Hapus "${deleteParticipantTarget.displayName}" beserta ${deleteParticipantTarget.payments.length} pencatatan pembayarannya dari agenda ini? Total kas dan patungan akan otomatis dihitung ulang.`
            : `Hapus "${deleteParticipantTarget?.displayName}" dari daftar peserta agenda ini?`
        }
      />

      <ConfirmDialog
        open={Boolean(deleteTxTarget)}
        onClose={() => setDeleteTxTarget(null)}
        onConfirm={handleDeleteTx}
        title="Hapus Pencatatan Transaksi"
        message={`Hapus pencatatan "${deleteTxTarget?.sourceOrTarget}" sebesar ${deleteTxTarget ? formatRupiah(deleteTxTarget.amount) : ''} (${deleteTxTarget?.txCode})? Saldo kas dan status pembayaran peserta akan otomatis diperbarui.`}
      />
    </div>
  );
}
