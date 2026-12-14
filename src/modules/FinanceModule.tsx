import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  BarChart3,
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Lock,
  Plus,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { DonutChart, GroupedMonthlyBarChart, CHART_PALETTE } from '../components/FinanceCharts';
import { GoogleSheetsSyncBar } from '../components/GoogleSheetsSyncBar';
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
  Pagination,
  SearchBar,
  Select,
  StatusText,
  Tabs,
  Textarea,
  useToast,
} from '../components/ui';
import { useAuth } from '../context/AuthContext';
import {
  exportTableToExcel,
  exportTableToPDF,
  formatDateId,
  formatRupiah,
} from '../lib/export';
import { authFetch, getGoogleAccessToken } from '../lib/firebase';
import { syncFinancialRecordsToGoogleSheets } from '../lib/google-sheets';
import { getJakartaToday } from '../shared/datetime';

interface KasGroupItem {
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

interface CategoryBreakdownItem {
  category: string;
  approvedAmount: number;
  pendingAmount: number;
  totalAmount: number;
  txCount: number;
}

interface AgendaSummaryItem {
  activityId: number;
  title: string;
  category: string;
  status: string;
  startAt: string;
  budgetPlanned: number;
  approvedIncome: number;
  pendingIncome: number;
  totalIncome: number;
  approvedExpense: number;
  pendingExpense: number;
  totalExpense: number;
  remainingBalance: number;
  totalParticipants: number;
  lunasCount: number;
  sebagianCount: number;
  belumBayarCount: number;
  paidNames: string[];
  partialNames: string[];
  unpaidNames: string[];
  participants: Array<{
    id: number;
    name: string;
    target: number;
    paid: number;
    pendingPaid: number;
    paymentStatus: 'lunas' | 'sebagian' | 'belum_bayar' | 'dibatalkan';
  }>;
}

interface FinanceSummary {
  balance: number;
  totalIncome: number;
  totalExpense: number;
  pendingIncome: number;
  pendingExpense: number;
  totalRecordedIncome: number;
  totalRecordedExpense: number;
  projectedBalance: number;
  pendingCount: number;
  incomeGroups: KasGroupItem[];
  expenseGroups: KasGroupItem[];
  incomeByCategory: CategoryBreakdownItem[];
  expenseByCategory: CategoryBreakdownItem[];
  paymentMethodBreakdown: Array<{ method: string; income: number; expense: number; count: number }>;
  agendaSummaries: AgendaSummaryItem[];
  monthlyRecap: Array<{
    month: string;
    income: number;
    expense: number;
    approvedIncome?: number;
    approvedExpense?: number;
    pendingIncome?: number;
    pendingExpense?: number;
  }>;
}

interface TransactionRow {
  id: number;
  txCode: string;
  type: 'pemasukan' | 'pengeluaran';
  category: string;
  sourceOrTarget: string;
  txDate: string;
  amount: number;
  description: string;
  activityId: number | null;
  activityTitle: string | null;
  paymentMethod: string;
  picName: string | null;
  receiptUrl: string | null;
  status: 'menunggu' | 'disetujui' | 'ditolak';
  rejectionReason: string | null;
  isLocked: boolean;
  sheetsSyncStatus: string;
}

const INCOME_CATEGORIES = [
  'Iuran anggota',
  'Donasi',
  'Sponsor',
  'Bantuan',
  'Hasil kegiatan',
  'Pemasukan lainnya',
];

const EXPENSE_CATEGORIES = [
  'Operasional organisasi',
  'Kegiatan',
  'Konsumsi',
  'Perlengkapan',
  'Administrasi',
  'Sosial',
  'Pengeluaran lainnya',
];

export function FinanceModule({
  onOpenAgendaDetail,
}: {
  onOpenAgendaDetail?: (activityId: number) => void;
}) {
  const { can, orgConfig, user } = useAuth();
  const { showToast } = useToast();

  const [tab, setTab] = useState<'analytics' | 'groups' | 'ledger' | 'recap'>('analytics');
  const [summary, setSummary] = useState<FinanceSummary | null>(null);
  const [transactions, setTransactions] = useState<TransactionRow[]>([]);
  const [activitiesList, setActivitiesList] = useState<Array<{ id: number; title: string }>>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const limit = 15;

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('semua');
  const [statusFilter, setStatusFilter] = useState('semua');
  const [activityFilter, setActivityFilter] = useState('semua');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [expandedAgendaIds, setExpandedAgendaIds] = useState<Record<number, boolean>>({});

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(() => ({
    type: 'pemasukan' as 'pemasukan' | 'pengeluaran',
    category: INCOME_CATEGORIES[0],
    sourceOrTarget: '',
    txDate: getJakartaToday(),
    amount: '',
    paymentMethod: 'Tunai' as 'Tunai' | 'Transfer Bank' | 'QRIS' | 'E-Wallet',
    description: '',
    activityId: '',
    receiptUrl: '',
    autoApprove: true,
    idempotencyKey: '',
  }));

  const [rejectTarget, setRejectTarget] = useState<TransactionRow | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<TransactionRow | null>(null);

  const [correctTx, setCorrectTx] = useState<TransactionRow | null>(null);
  const [correctAmount, setCorrectAmount] = useState('');
  const [correctDate, setCorrectDate] = useState('');
  const [correctDesc, setCorrectDesc] = useState('');
  const [correctReason, setCorrectReason] = useState('');
  const [savingCorrect, setSavingCorrect] = useState(false);

  const loadFinance = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ page: String(page), limit: String(limit) });
      if (typeFilter !== 'semua') params.set('type', typeFilter);
      if (statusFilter !== 'semua') params.set('status', statusFilter);
      if (activityFilter !== 'semua') params.set('activityId', activityFilter);
      if (search.trim()) params.set('search', search.trim());
      if (startDate) params.set('startDate', startDate);
      if (endDate) params.set('endDate', endDate);

      const [sumRes, txRes, actRes] = await Promise.all([
        authFetch('/api/finance/summary'),
        authFetch(`/api/finance/transactions?${params.toString()}`),
        authFetch('/api/activities'),
      ]);

      const sumJson = (await sumRes.json()) as FinanceSummary & { error?: string };
      const txJson = (await txRes.json()) as {
        transactions: TransactionRow[];
        total: number;
        error?: string;
      };
      if (!sumRes.ok) throw new Error(sumJson.error || 'Gagal memuat saldo kas.');
      if (!txRes.ok) throw new Error(txJson.error || 'Gagal memuat transaksi.');

      setSummary(sumJson);
      setTransactions(txJson.transactions);
      setTotal(txJson.total);

      if (actRes.ok) {
        const aJson = (await actRes.json()) as { activities: Array<{ id: number; title: string }> };
        setActivitiesList(aJson.activities);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data keuangan.');
    } finally {
      setLoading(false);
    }
  }, [page, typeFilter, statusFilter, activityFilter, search, startDate, endDate]);

  useEffect(() => {
    void loadFinance();
  }, [loadFinance]);

  const tryBackgroundSync = useCallback(async () => {
    const token = getGoogleAccessToken();
    if (!token) return;
    try {
      await syncFinancialRecordsToGoogleSheets({ accessToken: token, scope: 'full' });
    } catch {
      // Safe fallback; recorded in sync logs
    }
  }, []);

  function openCreateModal() {
    setForm({
      type: 'pemasukan',
      category: INCOME_CATEGORIES[0],
      sourceOrTarget: '',
      txDate: getJakartaToday(),
      amount: '',
      paymentMethod: 'Tunai',
      description: '',
      activityId: '',
      receiptUrl: '',
      autoApprove: can('finance:approve'),
      idempotencyKey: `kas-${crypto.randomUUID()}`,
    });
    setFormOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await authFetch('/api/finance/transactions', {
        method: 'POST',
        body: JSON.stringify({
          type: form.type,
          category: form.category,
          sourceOrTarget: form.sourceOrTarget.trim(),
          txDate: form.txDate,
          amount: Number(form.amount),
          paymentMethod: form.paymentMethod,
          picName: user?.displayName || null,
          description: form.description.trim(),
          activityId: form.activityId ? Number(form.activityId) : null,
          receiptUrl: form.receiptUrl.trim() || null,
          autoApprove: can('finance:approve') ? form.autoApprove : false,
          idempotencyKey: form.idempotencyKey || undefined,
        }),
      });
      const json = (await res.json()) as { error?: string; orgDeficitWarning?: boolean };
      if (!res.ok) throw new Error(json.error || 'Gagal menyimpan transaksi.');
      showToast(
        json.orgDeficitWarning
          ? 'Transaksi tercatat. Catatan: pengeluaran melebihi saldo kas saat ini (defisit sementara).'
          : 'Transaksi kas tercatat',
        json.orgDeficitWarning ? 'info' : 'success',
      );
      setFormOpen(false);
      await tryBackgroundSync();
      await loadFinance();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mencatat transaksi', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleApprove(tx: TransactionRow, decision: 'disetujui' | 'ditolak', reason?: string) {
    try {
      const res = await authFetch(`/api/finance/transactions/${tx.id}/approve`, {
        method: 'PATCH',
        body: JSON.stringify({ decision, rejectionReason: reason }),
      });
      const json = (await res.json()) as { error?: string; orgDeficitWarning?: boolean };
      if (!res.ok) throw new Error(json.error || 'Gagal memproses persetujuan.');
      showToast(
        decision === 'disetujui'
          ? json.orgDeficitWarning
            ? `Transaksi ${tx.txCode} disetujui (catatan: kas mengalami defisit sementara)`
            : `Transaksi ${tx.txCode} disetujui`
          : `Transaksi ${tx.txCode} ditolak`,
        decision === 'disetujui' && json.orgDeficitWarning ? 'info' : 'success',
      );
      setRejectTarget(null);
      setRejectReason('');
      await tryBackgroundSync();
      await loadFinance();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memproses persetujuan', 'error');
    }
  }

  async function handleSaveCorrection(e: React.FormEvent) {
    e.preventDefault();
    if (!correctTx) return;
    setSavingCorrect(true);
    try {
      const res = await authFetch(`/api/transactions/${correctTx.id}/correct`, {
        method: 'PATCH',
        body: JSON.stringify({
          amount: Number(correctAmount),
          txDate: correctDate,
          description: correctDesc.trim(),
          reason: correctReason.trim(),
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Gagal menyimpan koreksi.');
      showToast('Koreksi transaksi disimpan dengan jejak audit', 'success');
      setCorrectTx(null);
      await tryBackgroundSync();
      await loadFinance();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal koreksi transaksi', 'error');
    } finally {
      setSavingCorrect(false);
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    try {
      const res = await authFetch(`/api/finance/transactions/${deleteTarget.id}`, { method: 'DELETE' });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Gagal menghapus transaksi.');
      showToast('Transaksi dihapus', 'success');
      setDeleteTarget(null);
      await tryBackgroundSync();
      await loadFinance();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus', 'error');
    }
  }

  function handleExportPDF() {
    if (!summary) return;
    exportTableToPDF({
      orgName: orgConfig.orgName,
      title: 'Laporan Buku Kas & Transaksi Keuangan Terpadu',
      subtitle: 'Berdasarkan satu sumber transaksi terverifikasi (Umum & Agenda)',
      summaryLines: [
        `Saldo Kas Disetujui: ${formatRupiah(summary.balance)}`,
        `Total Pemasukan Tercatat: ${formatRupiah(summary.totalRecordedIncome)}   |   Total Pengeluaran Tercatat: ${formatRupiah(summary.totalRecordedExpense)}`,
      ],
      columns: ['Kode', 'Tanggal', 'Jenis', 'Kategori / Agenda', 'Sumber / Tujuan', 'Nominal', 'Status'],
      rows: transactions.map((t) => [
        t.txCode,
        t.txDate,
        t.type.toUpperCase(),
        t.activityTitle ? `Agenda: ${t.activityTitle}` : t.category,
        t.sourceOrTarget,
        formatRupiah(t.amount),
        t.status.toUpperCase(),
      ]),
      filename: 'laporan-kas-kumpulan-remaja',
    });
  }

  function handleExportExcel() {
    exportTableToExcel({
      sheetName: 'Buku Kas',
      title: `Buku Kas ${orgConfig.orgName}`,
      columns: [
        'Kode Transaksi',
        'Tanggal',
        'Jenis',
        'Kategori',
        'Agenda Terkait',
        'Sumber/Tujuan',
        'Metode',
        'Keterangan',
        'Nominal (Rp)',
        'Status',
      ],
      rows: transactions.map((t) => [
        t.txCode,
        t.txDate,
        t.type,
        t.category,
        t.activityTitle || 'Kas Umum Organisasi',
        t.sourceOrTarget,
        t.paymentMethod || 'Tunai',
        t.description,
        t.amount,
        t.status,
      ]),
      filename: 'laporan-kas-kumpulan-remaja',
    });
  }

  function handleGroupClick(g: KasGroupItem, txType: 'pemasukan' | 'pengeluaran') {
    if (g.activityId && onOpenAgendaDetail) {
      onOpenAgendaDetail(g.activityId);
      return;
    }
    setTypeFilter(txType);
    setActivityFilter(g.activityId ? String(g.activityId) : 'none');
    setSearch(g.activityId ? '' : g.label);
    setPage(1);
    setTab('ledger');
  }

  const cashFlowSlices = useMemo(() => {
    if (!summary) return [];
    return [
      {
        label: 'Total Pemasukan',
        value: summary.totalRecordedIncome,
        approvedValue: summary.totalIncome,
        pendingValue: summary.pendingIncome,
        color: '#15803D',
      },
      {
        label: 'Total Pengeluaran',
        value: summary.totalRecordedExpense,
        approvedValue: summary.totalExpense,
        pendingValue: summary.pendingExpense,
        color: '#B91C1C',
      },
    ];
  }, [summary]);

  const expenseCategorySlices = useMemo(() => {
    if (!summary) return [];
    return summary.expenseByCategory.map((c, idx) => ({
      label: c.category,
      value: c.totalAmount,
      approvedValue: c.approvedAmount,
      pendingValue: c.pendingAmount,
      count: c.txCount,
      color: CHART_PALETTE[(idx + 1) % CHART_PALETTE.length],
    }));
  }, [summary]);

  const incomeCategorySlices = useMemo(() => {
    if (!summary) return [];
    return summary.incomeByCategory.map((c, idx) => ({
      label: c.category,
      value: c.totalAmount,
      approvedValue: c.approvedAmount,
      pendingValue: c.pendingAmount,
      count: c.txCount,
      color: CHART_PALETTE[idx % CHART_PALETTE.length],
    }));
  }, [summary]);

  return (
    <div className="space-y-5">
      {/* Live Treasury Summary Strip */}
      {summary && (
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-[#1E3A34] text-white rounded-lg p-5">
            <p className="text-xs text-white/75">Saldo Kas Organisasi (Disetujui)</p>
            <p className="font-mono tabular-nums text-2xl font-bold mt-2">
              {formatRupiah(summary.balance)}
            </p>
            <p className="text-[11px] text-white/75 mt-1 font-mono tabular-nums">
              {summary.pendingIncome > 0 || summary.pendingExpense > 0
                ? `Proyeksi dgn tertunda: ${formatRupiah(summary.projectedBalance)}`
                : 'Mencakup kas umum & seluruh agenda'}
            </p>
          </div>
          <div className="bg-white border border-[#E4E2DC] rounded-lg p-5">
            <p className="text-xs text-[#5C6770]">Total Pemasukan Tercatat</p>
            <p className="font-mono tabular-nums text-xl font-bold text-[#15803D] mt-2">
              +{formatRupiah(summary.totalRecordedIncome)}
            </p>
            <p className="text-[11px] text-[#5C6770] mt-1 font-mono tabular-nums">
              Disetujui {formatRupiah(summary.totalIncome)} · Menunggu {formatRupiah(summary.pendingIncome)}
            </p>
          </div>
          <div className="bg-white border border-[#E4E2DC] rounded-lg p-5">
            <p className="text-xs text-[#5C6770]">Total Pengeluaran Tercatat</p>
            <p className="font-mono tabular-nums text-xl font-bold text-[#B91C1C] mt-2">
              -{formatRupiah(summary.totalRecordedExpense)}
            </p>
            <p className="text-[11px] text-[#5C6770] mt-1 font-mono tabular-nums">
              Disetujui {formatRupiah(summary.totalExpense)} · Menunggu {formatRupiah(summary.pendingExpense)}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setStatusFilter(summary.pendingCount > 0 ? 'menunggu' : 'semua');
              setPage(1);
              setTab('ledger');
            }}
            className="bg-white border border-[#E4E2DC] rounded-lg p-5 text-left hover:border-[#182026] transition-colors cursor-pointer"
          >
            <p className="text-xs text-[#5C6770]">Antrean Verifikasi</p>
            <p className="font-mono tabular-nums text-2xl font-bold text-[#182026] mt-2">
              {summary.pendingCount}
            </p>
            <p className="text-[11px] text-[#A91D22] font-medium mt-1">
              {summary.pendingCount > 0
                ? 'Klik untuk meninjau transaksi tertunda →'
                : 'Semua transaksi terverifikasi'}
            </p>
          </button>
        </section>
      )}

      {/* Google Sheets Integration Bar */}
      <GoogleSheetsSyncBar onSynced={loadFinance} />

      {/* Controls & Actions */}
      <div className="bg-white border border-[#E4E2DC] rounded-lg p-4 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <Tabs
            items={[
              { id: 'analytics', label: 'Analitik & Grafik' },
              { id: 'groups', label: 'Kas Agenda & Kelompok' },
              { id: 'ledger', label: 'Riwayat Transaksi' },
              { id: 'recap', label: 'Rekap Bulanan' },
            ]}
            active={tab}
            onChange={setTab}
          />
          <div className="flex flex-wrap items-center gap-2">
            {can('finance:export') && (
              <>
                <Button type="button" variant="outline" size="sm" onClick={handleExportExcel}>
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  Ekspor Excel
                </Button>
                <Button type="button" variant="outline" size="sm" onClick={handleExportPDF}>
                  <Download className="w-3.5 h-3.5" />
                  Ekspor PDF
                </Button>
              </>
            )}
            {can('finance:write') && (
              <Button type="button" size="sm" onClick={openCreateModal}>
                <Plus className="w-3.5 h-3.5" />
                Catat Transaksi
              </Button>
            )}
          </div>
        </div>

        {tab === 'ledger' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 pt-2 border-t border-[#E4E2DC]">
            <SearchBar
              value={search}
              onChange={(v) => {
                setSearch(v);
                setPage(1);
              }}
              placeholder="Cari kode atau keterangan..."
            />
            <Select
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="semua">Semua Jenis</option>
              <option value="pemasukan">Pemasukan</option>
              <option value="pengeluaran">Pengeluaran</option>
            </Select>
            <Select
              value={activityFilter}
              onChange={(e) => {
                setActivityFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="semua">Semua Sumber / Agenda</option>
              <option value="none">Kas Umum (Non-Agenda)</option>
              {activitiesList.map((a) => (
                <option key={a.id} value={a.id}>
                  Agenda: {a.title}
                </option>
              ))}
            </Select>
            <Select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="semua">Semua Status</option>
              <option value="menunggu">Menunggu Persetujuan</option>
              <option value="disetujui">Disetujui</option>
              <option value="ditolak">Ditolak</option>
            </Select>
            <Input
              type="date"
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                setPage(1);
              }}
              aria-label="Dari tanggal"
            />
            <Input
              type="date"
              value={endDate}
              onChange={(e) => {
                setEndDate(e.target.value);
                setPage(1);
              }}
              aria-label="Sampai tanggal"
            />
          </div>
        )}
      </div>

      {loading ? (
        <LoadingState rows={6} />
      ) : error ? (
        <ErrorState message={error} onRetry={loadFinance} />
      ) : tab === 'analytics' && summary ? (
        /* ==================== TAB 1: ANALITIK & GRAFIK VISUAL ==================== */
        <div className="space-y-5">
          {/* Interactive Bar Chart + Cash Flow Ratio Donut */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7">
              <GroupedMonthlyBarChart
                title="Grafik Arus Kas Bulanan (Pemasukan vs Pengeluaran)"
                subtitle="Klik atau arahkan kursor pada bulan untuk melihat rincian pemasukan, pengeluaran, dan selisih."
                data={summary.monthlyRecap}
                emptyText="Belum ada transaksi tercatat untuk grafik bulanan."
              />
            </div>
            <div className="lg:col-span-5">
              <DonutChart
                title="Rasio Pemasukan vs Pengeluaran"
                subtitle="Mencakup transaksi disetujui dan menunggu persetujuan"
                slices={cashFlowSlices}
                centerLabel="Total Arus"
                emptyText="Catat pemasukan atau pengeluaran untuk melihat rasio kas."
              />
            </div>
          </div>

          {/* Two Category Breakdown Donuts (Income & Expense) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <DonutChart
              title="Komposisi Pengeluaran per Kategori"
              subtitle="Seluruh pos pengeluaran organisasi & agenda kegiatan"
              slices={expenseCategorySlices}
              centerLabel="Pengeluaran"
              emptyText="Belum ada pengeluaran yang tercatat."
            />
            <DonutChart
              title="Komposisi Pemasukan per Sumber"
              subtitle="Iuran, sponsor, donasi, dan patungan agenda kegiatan"
              slices={incomeCategorySlices}
              centerLabel="Pemasukan"
              emptyText="Belum ada pemasukan yang tercatat."
            />
          </div>

          {/* Payment Methods & Quick Agenda Summary Strip */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-4 bg-white border border-[#E4E2DC] rounded-lg p-5 space-y-3">
              <div className="flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-[#1E3A34]" />
                <h3 className="font-display text-sm md:text-base font-bold text-[#182026]">
                  Metode Pembayaran
                </h3>
              </div>
              {summary.paymentMethodBreakdown.length === 0 ? (
                <p className="text-xs text-[#5C6770] py-4">Belum ada data metode pembayaran.</p>
              ) : (
                <div className="divide-y divide-[#E4E2DC]">
                  {summary.paymentMethodBreakdown.map((pm) => (
                    <div key={pm.method} className="py-2.5 flex items-center justify-between text-xs">
                      <div>
                        <p className="font-semibold text-[#182026]">{pm.method}</p>
                        <p className="text-[11px] text-[#5C6770] font-mono">{pm.count} transaksi</p>
                      </div>
                      <div className="text-right font-mono tabular-nums">
                        {pm.income > 0 && <p className="text-[#15803D]">+{formatRupiah(pm.income)}</p>}
                        {pm.expense > 0 && <p className="text-[#B91C1C]">-{formatRupiah(pm.expense)}</p>}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="lg:col-span-8 bg-white border border-[#E4E2DC] rounded-lg p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-sm md:text-base font-bold text-[#182026]">
                    Ringkasan Keuangan & Patungan Agenda
                  </h3>
                  <p className="text-xs text-[#5C6770]">
                    Pantau dana terkumpul, terpakai, dan siapa saja peserta yang sudah membayar
                  </p>
                </div>
                <Button type="button" variant="outline" size="sm" onClick={() => setTab('groups')}>
                  Lihat Semua Detail
                </Button>
              </div>
              {summary.agendaSummaries.length === 0 ? (
                <p className="text-xs text-[#5C6770] py-4">
                  Belum ada agenda kegiatan terdaftar. Buat agenda di menu Kegiatan untuk memantau patungan dan pengeluaran.
                </p>
              ) : (
                <div className="space-y-3">
                  {summary.agendaSummaries.slice(0, 4).map((ag) => (
                    <div
                      key={ag.activityId}
                      className="border border-[#E4E2DC] rounded-lg p-3.5 bg-[#FAF9F6] space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-sm font-bold text-[#182026]">{ag.title}</p>
                          <p className="text-[11px] text-[#5C6770]">
                            {ag.category} · {ag.totalParticipants} peserta ({ag.lunasCount} Lunas ·{' '}
                            {ag.sebagianCount} Sebagian · {ag.belumBayarCount} Belum)
                          </p>
                        </div>
                        {onOpenAgendaDetail && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => onOpenAgendaDetail(ag.activityId)}
                          >
                            Buka Agenda
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          </Button>
                        )}
                      </div>
                      <div className="grid grid-cols-3 gap-2 text-xs font-mono tabular-nums pt-1">
                        <div>
                          <span className="text-[11px] text-[#5C6770] font-sans block">Terkumpul</span>
                          <span className="font-bold text-[#15803D]">+{formatRupiah(ag.totalIncome)}</span>
                        </div>
                        <div>
                          <span className="text-[11px] text-[#5C6770] font-sans block">Terpakai</span>
                          <span className="font-bold text-[#B91C1C]">-{formatRupiah(ag.totalExpense)}</span>
                        </div>
                        <div>
                          <span className="text-[11px] text-[#5C6770] font-sans block">Sisa Dana</span>
                          <span
                            className={`font-bold ${
                              ag.remainingBalance < 0 ? 'text-[#B91C1C]' : 'text-[#182026]'
                            }`}
                          >
                            {formatRupiah(ag.remainingBalance)}
                          </span>
                        </div>
                      </div>
                      {ag.paidNames.length > 0 && (
                        <p className="text-[11px] text-[#15803D]">
                          <strong>Sudah Lunas:</strong> {ag.paidNames.join(', ')}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : tab === 'groups' && summary ? (
        /* ==================== TAB 2: KAS AGENDA, PESERTA & KELOMPOK ==================== */
        <div className="space-y-6">
          {/* Agenda Cash & Participant Payment Breakdown */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-bold text-[#182026]">
                  Rincian Kas Agenda & Daftar Peserta yang Sudah Bayar
                </h3>
                <p className="text-xs text-[#5C6770]">
                  Lihat rincian dana terkumpul, terpakai, serta nama peserta Lunas, Sebagian, dan Belum Bayar.
                </p>
              </div>
            </div>

            {summary.agendaSummaries.length === 0 ? (
              <div className="bg-white border border-[#E4E2DC] rounded-lg p-6 text-xs text-[#5C6770]">
                Belum ada agenda kegiatan. Buat agenda pada menu Kegiatan agar kas dan patungan tercatat otomatis di sini.
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {summary.agendaSummaries.map((ag) => {
                  const isExpanded = Boolean(expandedAgendaIds[ag.activityId]);
                  const pct =
                    ag.budgetPlanned > 0
                      ? Math.min(100, Math.round((ag.totalIncome / ag.budgetPlanned) * 100))
                      : 0;
                  return (
                    <div
                      key={ag.activityId}
                      className="bg-white border border-[#E4E2DC] rounded-lg overflow-hidden flex flex-col"
                    >
                      <div className="p-4 space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <h4 className="font-display text-sm font-bold text-[#182026]">{ag.title}</h4>
                              <StatusText tone={ag.status === 'selesai' ? 'success' : 'info'}>
                                {ag.status.replace(/_/g, ' ')}
                              </StatusText>
                            </div>
                            <p className="text-xs text-[#5C6770] mt-0.5">
                              {ag.category} · Target {formatRupiah(ag.budgetPlanned)} ({pct}%)
                            </p>
                          </div>
                          {onOpenAgendaDetail && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => onOpenAgendaDetail(ag.activityId)}
                            >
                              Kelola
                              <ArrowUpRight className="w-3.5 h-3.5" />
                            </Button>
                          )}
                        </div>

                        <div className="w-full h-2 bg-[#EFECE5] rounded-full overflow-hidden">
                          <div className="h-full bg-[#1E3A34]" style={{ width: `${pct}%` }} />
                        </div>

                        <div className="grid grid-cols-3 gap-3 p-3 rounded-md bg-[#FAF9F6] border border-[#E4E2DC] text-xs font-mono tabular-nums">
                          <div>
                            <span className="text-[11px] text-[#5C6770] font-sans block">Terkumpul</span>
                            <span className="font-bold text-[#15803D]">+{formatRupiah(ag.totalIncome)}</span>
                          </div>
                          <div>
                            <span className="text-[11px] text-[#5C6770] font-sans block">Terpakai</span>
                            <span className="font-bold text-[#B91C1C]">-{formatRupiah(ag.totalExpense)}</span>
                          </div>
                          <div>
                            <span className="text-[11px] text-[#5C6770] font-sans block">Sisa Dana</span>
                            <span
                              className={`font-bold ${
                                ag.remainingBalance < 0 ? 'text-[#B91C1C]' : 'text-[#182026]'
                              }`}
                            >
                              {formatRupiah(ag.remainingBalance)}
                            </span>
                          </div>
                        </div>

                        {/* Participant Payment Status Summary */}
                        <div className="pt-1 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2 text-[11px]">
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#F0FDF4] text-[#15803D] border border-[#BBF7D0] font-semibold">
                                Lunas: {ag.lunasCount}
                              </span>
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#FFFBEB] text-[#B45309] border border-[#FDE68A] font-semibold">
                                Sebagian: {ag.sebagianCount}
                              </span>
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#F1EFE9] text-[#5C6770] border border-[#E4E2DC] font-semibold">
                                Belum: {ag.belumBayarCount}
                              </span>
                            </div>
                            {ag.participants.length > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedAgendaIds((prev) => ({
                                    ...prev,
                                    [ag.activityId]: !isExpanded,
                                  }))
                                }
                                className="inline-flex items-center gap-1 text-xs font-semibold text-[#A91D22] hover:underline cursor-pointer"
                              >
                                <Users className="w-3.5 h-3.5" />
                                {isExpanded ? 'Tutup Daftar' : `Lihat ${ag.participants.length} Peserta`}
                                {isExpanded ? (
                                  <ChevronUp className="w-3.5 h-3.5" />
                                ) : (
                                  <ChevronDown className="w-3.5 h-3.5" />
                                )}
                              </button>
                            )}
                          </div>

                          {!isExpanded && ag.participants.length > 0 && (
                            <div className="text-xs text-[#5C6770] space-y-1">
                              {ag.paidNames.length > 0 && (
                                <p>
                                  <strong className="text-[#15803D]">Sudah Bayar (Lunas):</strong>{' '}
                                  {ag.paidNames.join(', ')}
                                </p>
                              )}
                              {ag.partialNames.length > 0 && (
                                <p>
                                  <strong className="text-[#B45309]">Bayar Sebagian:</strong>{' '}
                                  {ag.partialNames.join(', ')}
                                </p>
                              )}
                              {ag.unpaidNames.length > 0 && (
                                <p>
                                  <strong className="text-[#5C6770]">Belum Bayar:</strong>{' '}
                                  {ag.unpaidNames.join(', ')}
                                </p>
                              )}
                            </div>
                          )}

                          {isExpanded && ag.participants.length > 0 && (
                            <div className="border border-[#E4E2DC] rounded-md divide-y divide-[#E4E2DC] max-h-60 overflow-y-auto">
                              {ag.participants.map((p) => (
                                <div
                                  key={p.id}
                                  className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                                >
                                  <div>
                                    <p className="font-semibold text-[#182026]">{p.name}</p>
                                    <p className="font-mono text-[11px] text-[#5C6770]">
                                      Terbayar {formatRupiah(p.paid + p.pendingPaid)} / Target{' '}
                                      {formatRupiah(p.target)}
                                    </p>
                                  </div>
                                  <StatusText
                                    tone={
                                      p.paymentStatus === 'lunas'
                                        ? 'success'
                                        : p.paymentStatus === 'sebagian'
                                          ? 'warning'
                                          : 'neutral'
                                    }
                                  >
                                    {p.paymentStatus === 'lunas'
                                      ? 'Lunas'
                                      : p.paymentStatus === 'sebagian'
                                        ? 'Sebagian'
                                        : 'Belum Bayar'}
                                  </StatusText>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Grouped Income & Expense Breakdown Cards */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Pemasukan Group */}
            <div className="bg-white border border-[#E4E2DC] rounded-lg overflow-hidden">
              <div className="px-5 py-4 border-b border-[#E4E2DC] flex items-center justify-between bg-[#FAF9F6]">
                <div>
                  <h3 className="font-display text-base font-bold text-[#182026]">Kelompok Pemasukan</h3>
                  <p className="text-xs text-[#5C6770]">
                    Klik kelompok untuk membuka detail agenda atau daftar transaksi
                  </p>
                </div>
                <span className="font-mono tabular-nums text-sm font-bold text-[#15803D]">
                  +{formatRupiah(summary.totalRecordedIncome)}
                </span>
              </div>
              {summary.incomeGroups.length === 0 ? (
                <div className="p-6 text-xs text-[#5C6770]">Belum ada pemasukan tercatat.</div>
              ) : (
                <div className="divide-y divide-[#E4E2DC]">
                  {summary.incomeGroups.map((g) => (
                    <button
                      key={g.key}
                      type="button"
                      onClick={() => handleGroupClick(g, 'pemasukan')}
                      className="w-full px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#FAF9F6] transition-colors cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-semibold text-[#182026] truncate">{g.label}</p>
                          {g.activityId && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#A91D22]">
                              Detail Agenda
                              <ArrowUpRight className="w-3 h-3" />
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[#5C6770] mt-0.5 font-mono">
                          {g.txCount} transaksi
                          {g.pendingAmount > 0 ? ` · Menunggu ${formatRupiah(g.pendingAmount)}` : ''}
                        </p>
                      </div>
                      <span className="font-mono tabular-nums text-sm font-bold text-[#15803D] shrink-0">
                        +{formatRupiah(g.totalAmount)}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Pengeluaran Group */}
            <div className="bg-white border border-[#E4E2DC] rounded-lg overflow-hidden">
              <div className="px-5 py-4 border-b border-[#E4E2DC] flex items-center justify-between bg-[#FAF9F6]">
                <div>
                  <h3 className="font-display text-base font-bold text-[#182026]">Kelompok Pengeluaran</h3>
                  <p className="text-xs text-[#5C6770]">
                    Operasional organisasi maupun pengeluaran per agenda kegiatan
                  </p>
                </div>
                <span className="font-mono tabular-nums text-sm font-bold text-[#B91C1C]">
                  -{formatRupiah(summary.totalRecordedExpense)}
                </span>
              </div>
              {summary.expenseGroups.length === 0 ? (
                <div className="p-6 text-xs text-[#5C6770]">Belum ada pengeluaran tercatat.</div>
              ) : (
                <div className="divide-y divide-[#E4E2DC]">
                  {summary.expenseGroups.map((g) => (
                    <button
                      key={g.key}
                      type="button"
                      onClick={() => handleGroupClick(g, 'pengeluaran')}
                      className="w-full px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#FAF9F6] transition-colors cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-semibold text-[#182026] truncate">{g.label}</p>
                          {g.activityId && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#A91D22]">
                              Detail Agenda
                              <ArrowUpRight className="w-3 h-3" />
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[#5C6770] mt-0.5 font-mono">
                          {g.txCount} transaksi
                          {g.pendingAmount > 0 ? ` · Menunggu ${formatRupiah(g.pendingAmount)}` : ''}
                        </p>
                      </div>
                      <span className="font-mono tabular-nums text-sm font-bold text-[#B91C1C] shrink-0">
                        -{formatRupiah(g.totalAmount)}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : tab === 'recap' && summary ? (
        <div className="space-y-5">
          <GroupedMonthlyBarChart
            title="Visualisasi Rekapitulasi Bulanan"
            subtitle="Perbandingan arus pemasukan dan pengeluaran per bulan"
            data={summary.monthlyRecap}
          />

          <div className="bg-white border border-[#E4E2DC] rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E4E2DC]">
              <h3 className="font-display text-base font-semibold text-[#182026]">
                Tabel Rekapitulasi Keuangan Bulanan
              </h3>
            </div>
            {summary.monthlyRecap.length === 0 ? (
              <p className="p-6 text-xs text-[#5C6770]">Belum ada catatan transaksi bulanan.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#E4E2DC] bg-[#FAF9F6] text-[11px] font-semibold text-[#5C6770]">
                      <th className="py-3 px-4">Periode Bulan</th>
                      <th className="py-3 px-4 text-right">Pemasukan</th>
                      <th className="py-3 px-4 text-right">Pengeluaran</th>
                      <th className="py-3 px-4 text-right">Surplus / Defisit</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E4E2DC] text-sm font-mono tabular-nums">
                    {summary.monthlyRecap.map((m) => {
                      const net = m.income - m.expense;
                      return (
                        <tr key={m.month}>
                          <td className="py-3 px-4 font-semibold text-[#182026]">{m.month}</td>
                          <td className="py-3 px-4 text-right text-[#15803D]">+{formatRupiah(m.income)}</td>
                          <td className="py-3 px-4 text-right text-[#B91C1C]">-{formatRupiah(m.expense)}</td>
                          <td
                            className={`py-3 px-4 text-right font-semibold ${
                              net >= 0 ? 'text-[#182026]' : 'text-[#B91C1C]'
                            }`}
                          >
                            {formatRupiah(net)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : transactions.length === 0 ? (
        <EmptyState
          title="Belum ada transaksi yang sesuai"
          description="Catat pemasukan atau pengeluaran baru untuk mulai membukukan kas organisasi."
          actionLabel={can('finance:write') ? 'Catat Transaksi Pertama' : undefined}
          onAction={can('finance:write') ? openCreateModal : undefined}
        />
      ) : (
        <div className="bg-white border border-[#E4E2DC] rounded-lg overflow-hidden">
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E4E2DC] bg-[#FAF9F6] text-[11px] font-semibold text-[#5C6770]">
                  <th className="py-3 px-4">Kode & Tanggal</th>
                  <th className="py-3 px-4">Sumber / Tujuan & Uraian</th>
                  <th className="py-3 px-4">Kategori / Agenda</th>
                  <th className="py-3 px-4 text-right">Nominal</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E2DC] text-sm">
                {transactions.map((tx) => (
                  <tr key={tx.id} className="hover:bg-[#FAF9F6]">
                    <td className="py-3 px-4">
                      <p className="font-mono text-xs font-semibold text-[#182026] flex items-center gap-1">
                        {tx.txCode}
                        {tx.isLocked && <Lock className="w-3 h-3 text-[#5C6770]" />}
                      </p>
                      <p className="font-mono tabular-nums text-xs text-[#5C6770]">
                        {formatDateId(tx.txDate)}
                      </p>
                    </td>
                    <td className="py-3 px-4 max-w-md">
                      <p className="font-semibold text-[#182026]">{tx.sourceOrTarget}</p>
                      <p className="text-xs text-[#5C6770] mt-0.5">
                        {tx.paymentMethod} · {tx.description}
                      </p>
                      {tx.receiptUrl && (
                        <a
                          href={tx.receiptUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] text-[#A91D22] hover:underline mt-1"
                        >
                          <FileText className="w-3 h-3" />
                          Lihat Bukti Transaksi
                        </a>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs text-[#5C6770]">
                      <p className="font-medium text-[#182026]">{tx.category}</p>
                      {tx.activityId && tx.activityTitle && (
                        <button
                          type="button"
                          onClick={() => onOpenAgendaDetail && onOpenAgendaDetail(tx.activityId!)}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#A91D22] hover:underline mt-0.5 cursor-pointer"
                        >
                          <FolderOpen className="w-3 h-3" />
                          <span className="truncate max-w-[160px]">{tx.activityTitle}</span>
                        </button>
                      )}
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-mono tabular-nums font-semibold ${
                        tx.type === 'pemasukan' ? 'text-[#15803D]' : 'text-[#B91C1C]'
                      }`}
                    >
                      {tx.type === 'pemasukan' ? '+' : '-'}
                      {formatRupiah(tx.amount)}
                    </td>
                    <td className="py-3 px-4">
                      <StatusText
                        tone={
                          tx.status === 'disetujui'
                            ? 'success'
                            : tx.status === 'menunggu'
                              ? 'warning'
                              : 'danger'
                        }
                      >
                        {tx.status === 'disetujui'
                          ? 'Disetujui'
                          : tx.status === 'menunggu'
                            ? 'Menunggu'
                            : 'Ditolak'}
                      </StatusText>
                      {tx.rejectionReason && (
                        <p className="text-[11px] text-[#B91C1C] mt-0.5">{tx.rejectionReason}</p>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1">
                        {can('finance:approve') && tx.status === 'menunggu' && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleApprove(tx, 'disetujui')}
                              title="Setujui transaksi"
                              className="p-1.5 rounded bg-[#F0FDF4] text-[#15803D] hover:bg-[#DCFCE7] cursor-pointer"
                            >
                              <Check className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setRejectTarget(tx)}
                              title="Tolak transaksi"
                              className="p-1.5 rounded bg-[#FEF2F2] text-[#B91C1C] hover:bg-[#FEE2E2] cursor-pointer"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </>
                        )}
                        {can('finance:correct') && (
                          <button
                            type="button"
                            onClick={() => {
                              setCorrectTx(tx);
                              setCorrectAmount(String(tx.amount));
                              setCorrectDate(tx.txDate);
                              setCorrectDesc(tx.description);
                              setCorrectReason('');
                            }}
                            title="Koreksi transaksi"
                            className="px-2 py-1 rounded border border-[#E4E2DC] text-[11px] font-medium text-[#182026] hover:bg-[#F1EFE9] cursor-pointer"
                          >
                            Koreksi
                          </button>
                        )}
                        {can('finance:write') && !tx.isLocked && (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(tx)}
                            title="Hapus transaksi"
                            className="p-1.5 rounded text-[#5C6770] hover:text-[#B91C1C] hover:bg-[#FEF2F2] cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile List */}
          <div className="md:hidden divide-y divide-[#E4E2DC]">
            {transactions.map((tx) => (
              <div key={tx.id} className="p-4 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-[#182026]">{tx.sourceOrTarget}</p>
                    <p className="text-xs text-[#5C6770] font-mono">
                      {tx.txCode} · {formatDateId(tx.txDate)}
                    </p>
                  </div>
                  <p
                    className={`font-mono tabular-nums text-sm font-bold ${
                      tx.type === 'pemasukan' ? 'text-[#15803D]' : 'text-[#B91C1C]'
                    }`}
                  >
                    {tx.type === 'pemasukan' ? '+' : '-'}
                    {formatRupiah(tx.amount)}
                  </p>
                </div>
                <p className="text-xs text-[#5C6770]">{tx.description}</p>
                {tx.activityId && tx.activityTitle && onOpenAgendaDetail && (
                  <button
                    type="button"
                    onClick={() => onOpenAgendaDetail(tx.activityId!)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#A91D22]"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    Buka Agenda: {tx.activityTitle}
                  </button>
                )}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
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
                  <div className="flex flex-wrap items-center gap-1.5">
                    {can('finance:approve') && tx.status === 'menunggu' && (
                      <>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() => handleApprove(tx, 'disetujui')}
                        >
                          Setujui
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => setRejectTarget(tx)}
                        >
                          Tolak
                        </Button>
                      </>
                    )}
                    {can('finance:correct') && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setCorrectTx(tx);
                          setCorrectAmount(String(tx.amount));
                          setCorrectDate(tx.txDate);
                          setCorrectDesc(tx.description);
                          setCorrectReason('');
                        }}
                      >
                        Koreksi
                      </Button>
                    )}
                    {can('finance:write') && !tx.isLocked && (
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(tx)}
                        title="Hapus transaksi"
                        className="p-1.5 rounded border border-[#E4E2DC] text-[#5C6770] hover:text-[#B91C1C] hover:bg-[#FEF2F2] cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="px-4 pb-4">
            <Pagination page={page} limit={limit} total={total} onPageChange={setPage} />
          </div>
        </div>
      )}

      {/* Create Transaction Modal */}
      <Modal open={formOpen} onClose={() => setFormOpen(false)} title="Catat Transaksi Kas">
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Jenis Transaksi" required>
              <Select
                value={form.type}
                onChange={(e) => {
                  const nextType = e.target.value as 'pemasukan' | 'pengeluaran';
                  setForm({
                    ...form,
                    type: nextType,
                    category: nextType === 'pemasukan' ? INCOME_CATEGORIES[0] : EXPENSE_CATEGORIES[0],
                  });
                }}
              >
                <option value="pemasukan">Pemasukan Kas</option>
                <option value="pengeluaran">Pengeluaran Kas</option>
              </Select>
            </FormField>
            <FormField label="Kategori" required>
              <Select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
              >
                {(form.type === 'pemasukan' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField label="Tanggal Transaksi (WIB)" required>
              <Input
                type="date"
                required
                value={form.txDate}
                onChange={(e) => setForm({ ...form, txDate: e.target.value })}
              />
            </FormField>
            <FormField label="Nominal (Rp)" required>
              <Input
                type="number"
                min={100}
                required
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
                className="font-mono"
                placeholder="150000"
              />
            </FormField>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Metode Pembayaran">
              <Select
                value={form.paymentMethod}
                onChange={(e) =>
                  setForm({
                    ...form,
                    paymentMethod: e.target.value as 'Tunai' | 'Transfer Bank' | 'QRIS' | 'E-Wallet',
                  })
                }
              >
                <option value="Tunai">Tunai</option>
                <option value="Transfer Bank">Transfer Bank</option>
                <option value="QRIS">QRIS</option>
                <option value="E-Wallet">E-Wallet</option>
              </Select>
            </FormField>
            <FormField label="Terkait Agenda (Opsional)">
              <Select
                value={form.activityId}
                onChange={(e) => setForm({ ...form, activityId: e.target.value })}
              >
                <option value="">Kas Umum Organisasi</option>
                {activitiesList.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.title}
                  </option>
                ))}
              </Select>
            </FormField>
          </div>

          <FormField
            label={form.type === 'pemasukan' ? 'Sumber Pemasukan' : 'Tujuan Pengeluaran'}
            required
          >
            <Input
              required
              value={form.sourceOrTarget}
              onChange={(e) => setForm({ ...form, sourceOrTarget: e.target.value })}
              placeholder={
                form.type === 'pemasukan'
                  ? 'Contoh: Iuran Anggota Bulan Berjalan'
                  : 'Contoh: Pembelian Perlengkapan Kebersihan'
              }
            />
          </FormField>

          <FormField label="Deskripsi Transaksi" required>
            <Textarea
              required
              rows={2}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
          </FormField>

          <FormField label="Bukti / Nota Transaksi (Foto atau PDF)">
            <FileUploader
              label="Unggah Nota / Kwitansi"
              currentUrl={form.receiptUrl}
              onUploaded={(url) => setForm({ ...form, receiptUrl: url })}
            />
          </FormField>

          {can('finance:approve') && (
            <label className="flex items-center gap-2 text-xs text-[#182026] cursor-pointer">
              <input
                type="checkbox"
                checked={form.autoApprove}
                onChange={(e) => setForm({ ...form, autoApprove: e.target.checked })}
                className="rounded border-[#E4E2DC]"
              />
              <span>Langsung setujui transaksi ini ke saldo kas</span>
            </label>
          )}

          <div className="flex justify-end gap-2 pt-3 border-t border-[#E4E2DC]">
            <Button type="button" variant="outline" onClick={() => setFormOpen(false)}>
              Batal
            </Button>
            <Button type="submit" loading={saving}>
              Simpan Transaksi
            </Button>
          </div>
        </form>
      </Modal>

      {/* Correct Transaction Modal */}
      <Modal
        open={Boolean(correctTx)}
        onClose={() => setCorrectTx(null)}
        title={`Koreksi Transaksi ${correctTx?.txCode || ''}`}
        subtitle="Setiap koreksi dicatat pada audit trail."
      >
        {correctTx && (
          <form onSubmit={handleSaveCorrection} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <FormField label="Nominal Baru (Rp)" required>
                <Input
                  type="number"
                  min={100}
                  required
                  value={correctAmount}
                  onChange={(e) => setCorrectAmount(e.target.value)}
                  className="font-mono"
                />
              </FormField>
              <FormField label="Tanggal Transaksi (WIB)" required>
                <Input
                  type="date"
                  required
                  value={correctDate}
                  onChange={(e) => setCorrectDate(e.target.value)}
                />
              </FormField>
            </div>
            <FormField label="Deskripsi" required>
              <Textarea
                rows={2}
                required
                value={correctDesc}
                onChange={(e) => setCorrectDesc(e.target.value)}
              />
            </FormField>
            <FormField label="Alasan Koreksi (Wajib)" required>
              <Textarea
                rows={2}
                required
                minLength={5}
                value={correctReason}
                onChange={(e) => setCorrectReason(e.target.value)}
                placeholder="Jelaskan alasan koreksi pencatatan..."
              />
            </FormField>
            <div className="flex justify-end gap-2 pt-3 border-t border-[#E4E2DC]">
              <Button type="button" variant="outline" onClick={() => setCorrectTx(null)}>
                Batal
              </Button>
              <Button type="submit" loading={savingCorrect}>
                Simpan Koreksi
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Reject Reason Modal */}
      <Modal
        open={Boolean(rejectTarget)}
        onClose={() => setRejectTarget(null)}
        title={`Tolak Transaksi ${rejectTarget?.txCode || ''}`}
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <FormField label="Alasan Penolakan" required>
            <Textarea
              rows={3}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Contoh: Nota bukti transaksi belum jelas atau nominal perlu revisi."
            />
          </FormField>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setRejectTarget(null)}>
              Batal
            </Button>
            <Button
              type="button"
              variant="danger"
              onClick={() => rejectTarget && handleApprove(rejectTarget, 'ditolak', rejectReason)}
            >
              Tolak Transaksi
            </Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Hapus Transaksi Kas"
        message={`Hapus transaksi ${deleteTarget?.txCode} senilai ${deleteTarget ? formatRupiah(deleteTarget.amount) : ''}?`}
      />
    </div>
  );
}
