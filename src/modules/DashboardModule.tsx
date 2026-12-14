import { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  Bell,
  CalendarDays,
  CheckCircle2,
  Clock,
  Megaphone,
  Package,
  Users,
  Wallet,
} from 'lucide-react';
import type { NavRoute } from '../components/AppShell';
import {
  Button,
  ErrorState,
  LoadingState,
  SafeImage,
  StatusText,
} from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { formatDateId, formatDateTimeId, formatRupiah } from '../lib/export';
import { authFetch } from '../lib/firebase';
import { ROLE_LABELS } from '../shared/rbac';

interface DashboardResponse {
  canViewFinance: boolean;
  canViewMembersPii: boolean;
  memberStats: { total: number; active: number };
  activeOfficers: number;
  activityStats: {
    total: number;
    planned: number;
    pending: number;
    ongoing: number;
    completed: number;
  };
  upcomingActivities: Array<{
    id: number;
    title: string;
    category: string;
    location: string;
    startAt: string;
    status: string;
  }>;
  upcomingCalendar: Array<{
    id: number;
    title: string;
    eventType: string;
    startAt: string;
    location: string;
  }>;
  financeSummary: {
    balance: number;
    totalIncome: number;
    totalExpense: number;
    pendingCount: number;
    recentTransactions: Array<{
      id: number;
      txCode: string;
      type: string;
      category: string;
      sourceOrTarget: string;
      txDate: string;
      amount: number;
      status: string;
    }>;
  } | null;
  inventorySummary: {
    totalItems: number;
    totalUnits: number;
    availableUnits: number;
    needsMaintenance: number;
    activeLoans: number;
    pendingLoans: number;
  };
  recentAnnouncements: Array<{
    id: number;
    title: string;
    content: string;
    category: string;
    isPriority: boolean;
    publishedAt: string;
  }>;
  topActiveMembers: Array<{
    id: number;
    memberCode: string;
    fullName: string;
    positionTitle: string;
    activityScore: number;
    photoUrl: string | null;
    status: string;
  }>;
  unreadNotifications: Array<{
    id: number;
    title: string;
    message: string;
    type: string;
    createdAt: string;
  }>;
  unreadCount: number;
}

const ACTIVITY_STATUS_LABEL: Record<string, string> = {
  draft: 'Draf',
  direncanakan: 'Direncanakan',
  menunggu_persetujuan: 'Menunggu Persetujuan',
  berlangsung: 'Berlangsung',
  menunggu_penyelesaian_laporan: 'Menunggu Laporan',
  selesai: 'Selesai',
  dibatalkan: 'Dibatalkan',
};

export function DashboardModule({
  onNavigate,
  onUnreadCountChange,
}: {
  onNavigate: (route: NavRoute) => void;
  onUnreadCountChange: (count: number) => void;
}) {
  const { user, orgConfig } = useAuth();
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch('/api/dashboard');
      const json = (await res.json()) as DashboardResponse & { error?: string };
      if (!res.ok) throw new Error(json.error || 'Gagal memuat dashboard');
      setData(json);
      onUnreadCountChange(json.unreadCount ?? 0);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat ringkasan.');
    } finally {
      setLoading(false);
    }
  }, [onUnreadCountChange]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  if (loading) return <LoadingState rows={6} />;
  if (error || !data) {
    return <ErrorState message={error || 'Data dashboard tidak tersedia.'} onRetry={loadDashboard} />;
  }

  return (
    <div className="space-y-6">
      {/* Editorial Organization Masthead */}
      <section className="bg-white border border-[#E4E2DC] rounded-lg p-5 md:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <p className="text-xs text-[#5C6770]">
            {orgConfig.subUnit} · Masa Bakti {orgConfig.activePeriod} · Status:{' '}
            <span className="font-semibold text-[#182026]">
              {user ? ROLE_LABELS[user.role] : 'Pengunjung (Baca-Saja)'}
            </span>
          </p>
          <h2 className="font-display text-xl md:text-2xl font-bold text-[#182026] mt-1">
            Ringkasan Operasional {orgConfig.orgName}
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button type="button" variant="outline" size="sm" onClick={() => onNavigate('calendar')}>
            <CalendarDays className="w-3.5 h-3.5" />
            Kalender Organisasi
          </Button>
          <Button type="button" variant="primary" size="sm" onClick={() => onNavigate('activities')}>
            {user ? 'Kelola Kegiatan' : 'Lihat Kegiatan'}
          </Button>
        </div>
      </section>

      {/* Primary KPI Strip (Single-level clean borders, tabular-nums) */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E4E2DC] rounded-lg p-4 md:p-5">
          <div className="flex items-center justify-between text-xs text-[#5C6770]">
            <span>Keanggotaan Aktif</span>
            <Users className="w-4 h-4 text-[#1E3A34]" />
          </div>
          <p className="font-mono tabular-nums text-2xl md:text-3xl font-semibold text-[#182026] mt-2">
            {data.memberStats.active}
            <span className="text-sm font-normal text-[#5C6770]"> / {data.memberStats.total}</span>
          </p>
          <p className="text-xs text-[#5C6770] mt-1">
            {data.activeOfficers} pengurus aktif periode berjalan
          </p>
        </div>

        <div className="bg-white border border-[#E4E2DC] rounded-lg p-4 md:p-5">
          <div className="flex items-center justify-between text-xs text-[#5C6770]">
            <span>Program & Kegiatan</span>
            <CalendarDays className="w-4 h-4 text-[#A91D22]" />
          </div>
          <p className="font-mono tabular-nums text-2xl md:text-3xl font-semibold text-[#182026] mt-2">
            {data.activityStats.total}
          </p>
          <p className="text-xs text-[#5C6770] mt-1">
            {data.activityStats.planned + data.activityStats.ongoing} terjadwal ·{' '}
            {data.activityStats.completed} selesai
          </p>
        </div>

        {data.canViewFinance && data.financeSummary ? (
          <div className="bg-white border border-[#E4E2DC] rounded-lg p-4 md:p-5">
            <div className="flex items-center justify-between text-xs text-[#5C6770]">
              <span>Saldo Kas Disetujui</span>
              <Wallet className="w-4 h-4 text-[#15803D]" />
            </div>
            <p className="font-mono tabular-nums text-xl md:text-2xl font-semibold text-[#182026] mt-2 truncate">
              {formatRupiah(data.financeSummary.balance)}
            </p>
            <p className="text-xs text-[#5C6770] mt-1">
              {data.financeSummary.pendingCount > 0
                ? `${data.financeSummary.pendingCount} transaksi menunggu persetujuan`
                : 'Seluruh transaksi terverifikasi'}
            </p>
          </div>
        ) : (
          <div className="bg-white border border-[#E4E2DC] rounded-lg p-4 md:p-5">
            <div className="flex items-center justify-between text-xs text-[#5C6770]">
              <span>Pengumuman Aktif</span>
              <Megaphone className="w-4 h-4 text-[#A91D22]" />
            </div>
            <p className="font-mono tabular-nums text-2xl md:text-3xl font-semibold text-[#182026] mt-2">
              {data.recentAnnouncements.length}
            </p>
            <p className="text-xs text-[#5C6770] mt-1">Informasi resmi organisasi</p>
          </div>
        )}

        <div className="bg-white border border-[#E4E2DC] rounded-lg p-4 md:p-5">
          <div className="flex items-center justify-between text-xs text-[#5C6770]">
            <span>Aset & Inventaris</span>
            <Package className="w-4 h-4 text-[#1E3A34]" />
          </div>
          <p className="font-mono tabular-nums text-2xl md:text-3xl font-semibold text-[#182026] mt-2">
            {data.inventorySummary.availableUnits}
            <span className="text-sm font-normal text-[#5C6770]"> / {data.inventorySummary.totalUnits}</span>
          </p>
          <p className="text-xs text-[#5C6770] mt-1">
            {data.inventorySummary.activeLoans} dipinjam · {data.inventorySummary.needsMaintenance} perlu rawat
          </p>
        </div>
      </section>

      {/* Main Two-Column Asymmetric Section */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left 7 Cols: Agenda & Finance Ledger */}
        <div className="lg:col-span-7 space-y-6">
          {/* Upcoming Agenda */}
          <section className="bg-white border border-[#E4E2DC] rounded-lg">
            <div className="px-5 py-4 border-b border-[#E4E2DC] flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-semibold text-[#182026]">
                  Agenda Terdekat & Status Kegiatan
                </h3>
                <p className="text-xs text-[#5C6770] mt-0.5">
                  {data.activityStats.pending > 0
                    ? `${data.activityStats.pending} kegiatan menunggu persetujuan`
                    : 'Jadwal kegiatan dan rapat organisasi'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('activities')}
                className="text-xs font-medium text-[#A91D22] hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                Semua Kegiatan
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="divide-y divide-[#E4E2DC]">
              {data.upcomingActivities.length === 0 && data.upcomingCalendar.length === 0 ? (
                <p className="px-5 py-8 text-sm text-[#5C6770] text-center">
                  Belum ada agenda terdekat yang terjadwal.
                </p>
              ) : (
                <>
                  {data.upcomingActivities.map((act) => (
                    <div key={`a-${act.id}`} className="px-5 py-3.5 flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#182026] truncate">{act.title}</p>
                        <p className="text-xs text-[#5C6770] mt-0.5">
                          <span className="font-mono tabular-nums">{formatDateTimeId(act.startAt)}</span> ·{' '}
                          {act.location} · {act.category}
                        </p>
                      </div>
                      <StatusText
                        tone={
                          act.status === 'berlangsung'
                            ? 'success'
                            : act.status === 'menunggu_persetujuan'
                              ? 'warning'
                              : 'info'
                        }
                      >
                        {ACTIVITY_STATUS_LABEL[act.status] || act.status}
                      </StatusText>
                    </div>
                  ))}
                  {data.upcomingCalendar.slice(0, 2).map((cal) => (
                    <div key={`c-${cal.id}`} className="px-5 py-3 flex items-center justify-between gap-3 bg-[#FAF9F6]">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[#182026] truncate">{cal.title}</p>
                        <p className="text-xs text-[#5C6770] mt-0.5">
                          <span className="font-mono tabular-nums">{formatDateTimeId(cal.startAt)}</span> ·{' '}
                          {cal.location}
                        </p>
                      </div>
                      <StatusText tone="neutral">{cal.eventType.replace('_', ' ')}</StatusText>
                    </div>
                  ))}
                </>
              )}
            </div>
          </section>

          {/* Role-gated Finance Ledger Preview */}
          {data.canViewFinance && data.financeSummary && (
            <section className="bg-white border border-[#E4E2DC] rounded-lg">
              <div className="px-5 py-4 border-b border-[#E4E2DC] flex items-center justify-between">
                <div>
                  <h3 className="font-display text-base font-semibold text-[#182026]">
                    Arus Kas Organisasi Terbaru
                  </h3>
                  <p className="text-xs text-[#5C6770] mt-0.5">
                    Total Masuk{' '}
                    <span className="font-mono tabular-nums text-[#15803D] font-medium">
                      {formatRupiah(data.financeSummary.totalIncome)}
                    </span>{' '}
                    · Total Keluar{' '}
                    <span className="font-mono tabular-nums text-[#B91C1C] font-medium">
                      {formatRupiah(data.financeSummary.totalExpense)}
                    </span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('finance')}
                  className="text-xs font-medium text-[#A91D22] hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  Buku Kas
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="divide-y divide-[#E4E2DC]">
                {data.financeSummary.recentTransactions.length === 0 ? (
                  <p className="px-5 py-7 text-xs text-[#5C6770] text-center">
                    Belum ada transaksi keuangan tercatat. Catat pemasukan atau pengeluaran dari menu Buku Kas atau Detail Agenda.
                  </p>
                ) : (
                  data.financeSummary.recentTransactions.map((tx) => (
                    <div key={tx.id} className="px-5 py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[#182026] truncate">{tx.sourceOrTarget}</p>
                        <p className="text-xs text-[#5C6770] mt-0.5">
                          <span className="font-mono">{tx.txCode}</span> · {formatDateId(tx.txDate)} ·{' '}
                          {tx.category}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p
                          className={`font-mono tabular-nums text-sm font-semibold ${
                            tx.type === 'pemasukan' ? 'text-[#15803D]' : 'text-[#B91C1C]'
                          }`}
                        >
                          {tx.type === 'pemasukan' ? '+' : '-'}
                          {formatRupiah(tx.amount)}
                        </p>
                        <p className="text-[11px] text-[#5C6770]">
                          {tx.status === 'disetujui' ? 'Disetujui' : tx.status === 'menunggu' ? 'Menunggu' : 'Ditolak'}
                        </p>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>
          )}
        </div>

        {/* Right 5 Cols: Notifications, Announcements & Active Members */}
        <div className="lg:col-span-5 space-y-6">
          {/* Actionable Notifications */}
          <section className="bg-white border border-[#E4E2DC] rounded-lg">
            <div className="px-5 py-4 border-b border-[#E4E2DC] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Bell className="w-4 h-4 text-[#A91D22]" />
                <h3 className="font-display text-base font-semibold text-[#182026]">
                  Perlu Perhatian ({data.unreadCount})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('notifications')}
                className="text-xs font-medium text-[#A91D22] hover:underline cursor-pointer"
              >
                Lihat Semua
              </button>
            </div>
            <div className="divide-y divide-[#E4E2DC]">
              {data.unreadNotifications.length === 0 ? (
                <div className="px-5 py-6 flex items-center gap-2.5 text-xs text-[#5C6770]">
                  <CheckCircle2 className="w-4 h-4 text-[#15803D]" />
                  <span>Semua notifikasi sudah Anda baca.</span>
                </div>
              ) : (
                data.unreadNotifications.slice(0, 4).map((n) => (
                  <div key={n.id} className="px-5 py-3">
                    <p className="text-sm font-semibold text-[#182026]">{n.title}</p>
                    <p className="text-xs text-[#5C6770] mt-0.5 line-clamp-2">{n.message}</p>
                  </div>
                ))
              )}
            </div>
          </section>

          {/* Latest Announcements */}
          <section className="bg-white border border-[#E4E2DC] rounded-lg">
            <div className="px-5 py-4 border-b border-[#E4E2DC] flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-[#182026]">
                Pengumuman Terbaru
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('announcements')}
                className="text-xs font-medium text-[#A91D22] hover:underline cursor-pointer"
              >
                Buka Papan
              </button>
            </div>
            <div className="divide-y divide-[#E4E2DC]">
              {data.recentAnnouncements.length === 0 ? (
                <p className="px-5 py-7 text-xs text-[#5C6770] text-center">
                  Belum ada pengumuman yang dipublikasikan.
                </p>
              ) : (
                data.recentAnnouncements.map((ann) => (
                  <div key={ann.id} className="px-5 py-3.5">
                    <div className="flex items-center gap-2 text-xs text-[#5C6770]">
                      <span>{ann.category}</span>
                      <span>·</span>
                      <span className="font-mono tabular-nums">{formatDateId(ann.publishedAt)}</span>
                      {ann.isPriority && (
                        <>
                          <span>·</span>
                          <span className="font-semibold text-[#A91D22]">Prioritas</span>
                        </>
                      )}
                    </div>
                    <p className="text-sm font-semibold text-[#182026] mt-1">{ann.title}</p>
                    <p className="text-xs text-[#5C6770] mt-1 line-clamp-2">{ann.content}</p>
                  </div>
                ))
              )}
            </div>
          </section>

          {/* Member Activity Ranking */}
          <section className="bg-white border border-[#E4E2DC] rounded-lg">
            <div className="px-5 py-4 border-b border-[#E4E2DC] flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-[#182026]">
                Keaktifan Anggota
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('members')}
                className="text-xs font-medium text-[#A91D22] hover:underline cursor-pointer"
              >
                Direktori
              </button>
            </div>
            <div className="divide-y divide-[#E4E2DC]">
              {data.topActiveMembers.length === 0 ? (
                <p className="px-5 py-7 text-xs text-[#5C6770] text-center">
                  Belum ada anggota terdaftar di direktori organisasi.
                </p>
              ) : (
                data.topActiveMembers.map((m) => (
                  <div key={m.id} className="px-5 py-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <SafeImage
                        src={m.photoUrl}
                        alt={m.fullName}
                        className="w-8 h-8 rounded-md object-cover border border-[#E4E2DC] shrink-0"
                        fallbackText={m.fullName}
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[#182026] truncate">{m.fullName}</p>
                        <p className="text-xs text-[#5C6770] truncate">{m.positionTitle}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 text-xs font-mono tabular-nums font-semibold text-[#1E3A34] shrink-0">
                      <Clock className="w-3.5 h-3.5 text-[#5C6770]" />
                      <span>{m.activityScore} poin</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
