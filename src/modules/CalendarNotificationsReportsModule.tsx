import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  Button,
  EmptyState,
  ErrorState,
  FormField,
  Input,
  LoadingState,
  Modal,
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
  formatDateTimeId,
  formatRupiah,
} from '../lib/export';
import { authFetch } from '../lib/firebase';
import { getJakartaToday } from '../shared/datetime';

// ==================== CALENDAR MODULE ====================
interface CalendarItem {
  uid: string;
  id: number;
  source: 'calendar_events' | 'activities' | 'inventory_loans';
  title: string;
  category: string;
  startAt: string;
  endAt: string;
  location: string;
  description: string;
  status?: string;
}

export function CalendarModule() {
  const { can } = useAuth();
  const { showToast } = useToast();
  const todayIso = getJakartaToday();

  const [events, setEvents] = useState<CalendarItem[]>([]);
  const [view, setView] = useState<'bulanan' | 'mingguan' | 'harian'>('bulanan');
  const [cursorDate, setCursorDate] = useState(() => new Date(`${todayIso}T00:00:00`));
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    title: '',
    eventType: 'rapat' as 'rapat' | 'agenda' | 'tenggat_administrasi',
    startAt: `${todayIso}T19:00`,
    endAt: `${todayIso}T21:00`,
    location: 'Balai Warga RT 11 / RW 12 Taman Edelweiss',
    description: '',
  });

  const loadCalendar = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch('/api/calendar');
      const json = (await res.json()) as { events: CalendarItem[]; error?: string };
      if (!res.ok) throw new Error(json.error || 'Gagal memuat kalender.');
      setEvents(json.events);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat kalender.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCalendar();
  }, [loadCalendar]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await authFetch('/api/calendar', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Gagal menyimpan agenda.');
      showToast('Agenda kalender ditambahkan', 'success');
      setFormOpen(false);
      await loadCalendar();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan agenda', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteCalendarEvent(id: number) {
    try {
      const res = await authFetch(`/api/calendar/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Gagal menghapus agenda.');
      showToast('Agenda dihapus', 'success');
      await loadCalendar();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus', 'error');
    }
  }

  function shiftPeriod(delta: number) {
    const next = new Date(cursorDate);
    if (view === 'bulanan') next.setMonth(next.getMonth() + delta);
    else if (view === 'mingguan') next.setDate(next.getDate() + delta * 7);
    else next.setDate(next.getDate() + delta);
    setCursorDate(next);
    setSelectedDay(null);
  }

  function jumpToToday() {
    setCursorDate(new Date(`${todayIso}T00:00:00`));
    setSelectedDay(todayIso);
  }

  const year = cursorDate.getFullYear();
  const month = cursorDate.getMonth();
  const monthPrefix = `${year}-${String(month + 1).padStart(2, '0')}`;

  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const firstDayOffset = (new Date(year, month, 1).getDay() + 6) % 7;
  const monthTitle = new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric' }).format(cursorDate);

  const cursorIso = `${year}-${String(month + 1).padStart(2, '0')}-${String(cursorDate.getDate()).padStart(2, '0')}`;
  const weekStart = new Date(cursorDate);
  weekStart.setDate(cursorDate.getDate() - ((cursorDate.getDay() + 6) % 7));
  const weekDays = Array.from({ length: 7 }).map((_, i) => {
    const d = new Date(weekStart);
    d.setDate(weekStart.getDate() + i);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });

  const filteredEvents = events.filter((ev) => {
    const dayStr = ev.startAt.slice(0, 10);
    if (view === 'bulanan') {
      if (selectedDay) return dayStr === selectedDay;
      return dayStr.startsWith(monthPrefix);
    }
    if (view === 'mingguan') return weekDays.includes(dayStr);
    return dayStr === cursorIso;
  });

  function getEventPillClass(ev: CalendarItem) {
    if (ev.source === 'activities') {
      if (ev.status === 'selesai') return 'bg-[#F0FDF4] text-[#15803D] border border-[#BBF7D0] font-medium';
      return 'bg-[#FEF2F2] text-[#A91D22] border border-[#FECACA] font-medium';
    }
    if (ev.source === 'inventory_loans') return 'bg-[#FFFBEB] text-[#B45309] border border-[#FDE68A]';
    return 'bg-[#EFF6FF] text-[#1D4ED8] border border-[#BFDBFE]';
  }

  return (
    <div className="space-y-5">
      <div className="bg-white border border-[#E4E2DC] rounded-lg p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <Tabs
            items={[
              { id: 'bulanan', label: 'Bulanan' },
              { id: 'mingguan', label: 'Mingguan' },
              { id: 'harian', label: 'Harian' },
            ]}
            active={view}
            onChange={(v) => {
              setView(v);
              setSelectedDay(null);
            }}
          />
          <div className="flex items-center gap-1.5">
            <Button type="button" variant="outline" size="sm" onClick={() => shiftPeriod(-1)} aria-label="Periode sebelumnya">
              <ChevronLeft className="w-4 h-4" />
            </Button>
            <span className="text-sm font-semibold text-[#182026] px-2 min-w-[140px] text-center capitalize">
              {view === 'bulanan' ? monthTitle : formatDateId(cursorIso)}
            </span>
            <Button type="button" variant="outline" size="sm" onClick={() => shiftPeriod(1)} aria-label="Periode berikutnya">
              <ChevronRight className="w-4 h-4" />
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={jumpToToday}>
              Hari Ini
            </Button>
          </div>
        </div>
        {can('calendar:write') && (
          <Button
            type="button"
            size="sm"
            onClick={() => {
              const baseDay = selectedDay || todayIso;
              setForm((prev) => ({
                ...prev,
                startAt: `${baseDay}T19:00`,
                endAt: `${baseDay}T21:00`,
              }));
              setFormOpen(true);
            }}
          >
            <Plus className="w-3.5 h-3.5" />
            Tambah Agenda
          </Button>
        )}
      </div>

      {loading ? (
        <LoadingState rows={5} />
      ) : error ? (
        <ErrorState message={error} onRetry={loadCalendar} />
      ) : (
        <div className="space-y-5">
          {view === 'bulanan' && (
            <div className="bg-white border border-[#E4E2DC] rounded-lg overflow-hidden">
              {/* Color Legend */}
              <div className="px-4 py-2.5 border-b border-[#E4E2DC] bg-[#FAF9F6] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#5C6770]">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-[#A91D22] inline-block" />
                    Kegiatan Aktif
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-[#15803D] inline-block" />
                    Kegiatan Selesai
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-[#1D4ED8] inline-block" />
                    Rapat / Kalender
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-[#B45309] inline-block" />
                    Peminjaman Aset
                  </span>
                </div>
                {selectedDay && (
                  <button
                    type="button"
                    onClick={() => setSelectedDay(null)}
                    className="font-semibold text-[#A91D22] hover:underline cursor-pointer"
                  >
                    Tampilkan Semua di Bulan {monthTitle}
                  </button>
                )}
              </div>

              <div className="overflow-x-auto">
                <div className="min-w-[600px]">
                  <div className="grid grid-cols-7 border-b border-[#E4E2DC] bg-[#FAF9F6] text-xs font-semibold text-[#5C6770]">
                    {['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'].map((d) => (
                      <div key={d} className="py-2.5 px-3 text-center">
                        {d}
                      </div>
                    ))}
                  </div>
                  <div className="grid grid-cols-7 divide-x divide-y divide-[#E4E2DC]">
                    {Array.from({ length: firstDayOffset }).map((_, i) => (
                      <div key={`empty-${i}`} className="min-h-[86px] bg-[#FAF9F6]" />
                    ))}
                    {Array.from({ length: daysInMonth }).map((_, idx) => {
                      const dayNum = idx + 1;
                      const dayIso = `${monthPrefix}-${String(dayNum).padStart(2, '0')}`;
                      const dayEvents = events.filter((e) => e.startAt.slice(0, 10) === dayIso);
                      const isToday = dayIso === todayIso;
                      const isSelected = dayIso === selectedDay;

                      return (
                        <button
                          key={dayIso}
                          type="button"
                          onClick={() => setSelectedDay(isSelected ? null : dayIso)}
                          className={`min-h-[86px] p-2 text-left align-top transition-colors cursor-pointer flex flex-col justify-start ${
                            isSelected
                              ? 'bg-[#FEF2F2]/70 ring-1 ring-inset ring-[#A91D22]'
                              : isToday
                                ? 'bg-[#F0FDF4]/60'
                                : 'bg-white hover:bg-[#FAF9F6]'
                          }`}
                        >
                          <div className="flex items-center justify-between w-full">
                            <span
                              className={`font-mono text-xs font-semibold inline-flex items-center justify-center w-6 h-6 rounded-full ${
                                isToday
                                  ? 'bg-[#A91D22] text-white'
                                  : isSelected
                                    ? 'bg-[#182026] text-white'
                                    : 'text-[#5C6770]'
                              }`}
                            >
                              {dayNum}
                            </span>
                            {dayEvents.length > 0 && (
                              <span className="font-mono text-[10px] text-[#5C6770]">
                                {dayEvents.length}
                              </span>
                            )}
                          </div>
                          <div className="mt-1.5 space-y-1 w-full">
                            {dayEvents.slice(0, 2).map((ev) => (
                              <div
                                key={ev.uid}
                                className={`px-1.5 py-0.5 rounded text-[10px] truncate ${getEventPillClass(ev)}`}
                                title={`${ev.title} (${ev.location})`}
                              >
                                {ev.title}
                              </div>
                            ))}
                            {dayEvents.length > 2 && (
                              <p className="text-[10px] text-[#5C6770] font-mono">
                                +{dayEvents.length - 2} agenda
                              </p>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}

          <div className="bg-white border border-[#E4E2DC] rounded-lg">
            <div className="px-5 py-3.5 border-b border-[#E4E2DC] flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-sm font-semibold text-[#182026]">
                {selectedDay
                  ? `Agenda Tanggal ${formatDateId(selectedDay)} (${filteredEvents.length})`
                  : `Daftar Agenda Terintegrasi (${filteredEvents.length})`}
              </h3>
              {selectedDay && (
                <button
                  type="button"
                  onClick={() => setSelectedDay(null)}
                  className="text-xs font-semibold text-[#A91D22] hover:underline cursor-pointer"
                >
                  Lihat Semua di {monthTitle}
                </button>
              )}
            </div>
            {filteredEvents.length === 0 ? (
              <p className="p-6 text-sm text-[#5C6770] text-center">
                Tidak ada jadwal kegiatan, rapat, atau pengembalian inventaris pada{' '}
                {selectedDay ? `tanggal ${formatDateId(selectedDay)}` : 'rentang waktu ini'}.
              </p>
            ) : (
              <div className="divide-y divide-[#E4E2DC]">
                {filteredEvents.map((ev) => (
                  <div key={ev.uid} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#FAF9F6]">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusText
                          tone={
                            ev.source === 'activities'
                              ? ev.status === 'selesai'
                                ? 'success'
                                : 'danger'
                              : ev.source === 'inventory_loans'
                                ? 'warning'
                                : 'info'
                          }
                        >
                          {ev.category.replace('_', ' ')}
                        </StatusText>
                        <span className="font-mono text-xs text-[#5C6770]">
                          {formatDateTimeId(ev.startAt)}
                        </span>
                      </div>
                      <p className="text-sm font-semibold text-[#182026] mt-1">{ev.title}</p>
                      <p className="text-xs text-[#5C6770]">
                        {ev.location} · {ev.description}
                      </p>
                    </div>
                    {ev.source === 'calendar_events' && can('calendar:write') && (
                      <button
                        type="button"
                        onClick={() => handleDeleteCalendarEvent(ev.id)}
                        className="p-2 rounded text-[#5C6770] hover:text-[#B91C1C] hover:bg-[#FEF2F2] self-start sm:self-center cursor-pointer"
                        aria-label={`Hapus ${ev.title}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      <Modal open={formOpen} onClose={() => setFormOpen(false)} title="Tambah Agenda Kalender Organisasi">
        <form onSubmit={handleSave} className="space-y-4">
          <FormField label="Judul Agenda" required>
            <Input
              required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
            />
          </FormField>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Jenis Agenda" required>
              <Select
                value={form.eventType}
                onChange={(e) =>
                  setForm({ ...form, eventType: e.target.value as 'rapat' | 'agenda' | 'tenggat_administrasi' })
                }
              >
                <option value="rapat">Rapat Pengurus</option>
                <option value="agenda">Agenda Organisasi</option>
                <option value="tenggat_administrasi">Tenggat Administrasi</option>
              </Select>
            </FormField>
            <FormField label="Lokasi" required>
              <Input
                required
                value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
              />
            </FormField>
            <FormField label="Mulai" required>
              <Input
                type="datetime-local"
                required
                value={form.startAt}
                onChange={(e) => setForm({ ...form, startAt: e.target.value })}
              />
            </FormField>
            <FormField label="Selesai" required>
              <Input
                type="datetime-local"
                required
                value={form.endAt}
                onChange={(e) => setForm({ ...form, endAt: e.target.value })}
              />
            </FormField>
          </div>
          <FormField label="Keterangan" required>
            <Textarea
              required
              rows={3}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
          </FormField>
          <div className="flex justify-end gap-2 pt-3 border-t border-[#E4E2DC]">
            <Button type="button" variant="outline" onClick={() => setFormOpen(false)}>
              Batal
            </Button>
            <Button type="submit" loading={saving}>
              Simpan Agenda
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

// ==================== NOTIFICATIONS MODULE ====================
interface NotificationRow {
  id: number;
  title: string;
  message: string;
  type: string;
  isRead: boolean;
  createdAt: string;
}

export function NotificationsModule({
  onUnreadCountChange,
}: {
  onUnreadCountChange: (count: number) => void;
}) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [items, setItems] = useState<NotificationRow[]>([]);
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [loading, setLoading] = useState(true);

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/notifications');
      const json = (await res.json()) as { notifications: NotificationRow[]; unreadCount: number };
      if (res.ok) {
        setItems(json.notifications);
        onUnreadCountChange(json.unreadCount);
      }
    } finally {
      setLoading(false);
    }
  }, [onUnreadCountChange]);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  async function markRead(id: number) {
    const res = await authFetch(`/api/notifications/${id}/read`, { method: 'POST' });
    if (res.ok) await loadNotifications();
  }

  async function markAllRead() {
    const res = await authFetch('/api/notifications/read-all', { method: 'POST' });
    if (res.ok) {
      showToast('Seluruh notifikasi ditandai sudah dibaca', 'success');
      await loadNotifications();
    }
  }

  const displayed = filter === 'unread' ? items.filter((n) => !n.isRead) : items;

  return (
    <div className="space-y-5">
      <div className="bg-white border border-[#E4E2DC] rounded-lg p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <Tabs
          items={[
            { id: 'all', label: 'Semua', count: items.length },
            { id: 'unread', label: 'Belum Dibaca', count: items.filter((n) => !n.isRead).length },
          ]}
          active={filter}
          onChange={setFilter}
        />
        {user && (
          <Button type="button" variant="outline" size="sm" onClick={markAllRead}>
            <CheckCheck className="w-3.5 h-3.5" />
            Tandai Semua Dibaca
          </Button>
        )}
      </div>

      {loading ? (
        <LoadingState rows={4} />
      ) : displayed.length === 0 ? (
        <EmptyState
          title="Tidak ada notifikasi"
          description="Seluruh informasi dan pengingat organisasi telah Anda baca."
        />
      ) : (
        <div className="bg-white border border-[#E4E2DC] rounded-lg divide-y divide-[#E4E2DC]">
          {displayed.map((n) => (
            <div
              key={n.id}
              className={`p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                n.isRead ? 'bg-white' : 'bg-[#FAF9F6]'
              }`}
            >
              <div>
                <div className="flex items-center gap-2 text-xs text-[#5C6770]">
                  <StatusText tone={n.isRead ? 'neutral' : 'warning'}>
                    {n.isRead ? 'Dibaca' : 'Baru'}
                  </StatusText>
                  <span>{n.type}</span>
                  <span>·</span>
                  <span className="font-mono">{formatDateTimeId(n.createdAt)}</span>
                </div>
                <p className="text-sm font-semibold text-[#182026] mt-1">{n.title}</p>
                <p className="text-xs text-[#5C6770] mt-0.5">{n.message}</p>
              </div>
              {user && !n.isRead && (
                <Button type="button" variant="outline" size="sm" onClick={() => markRead(n.id)}>
                  Tandai Dibaca
                </Button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ==================== REPORTS & STATISTICS MODULE ====================
interface ReportOverview {
  year: string;
  membersByDivision: Array<{ divisionName: string; total: number; active: number }>;
  activityByStatus: Array<{ status: string; count: number; totalBudget: number }>;
  financeByCategory: Array<{ type: string; category: string; total: number }>;
  inventoryConditions: Array<{ condition: string; itemCount: number; totalUnits: number }>;
  letterSummary: Array<{ direction: string; count: number }>;
  memberActivityRank: Array<{
    memberCode: string;
    fullName: string;
    positionTitle: string;
    activityScore: number;
    status: string;
  }>;
}

export function ReportsModule() {
  const { can, orgConfig } = useAuth();
  const currentYearNum = Number(getJakartaToday().slice(0, 4)) || 2026;
  const yearOptions = Array.from(
    new Set([String(currentYearNum + 1), String(currentYearNum), String(currentYearNum - 1), '2026', '2025', '2024']),
  ).sort((a, b) => Number(b) - Number(a));

  const [year, setYear] = useState(String(currentYearNum));
  const [data, setData] = useState<ReportOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadReports = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch(`/api/reports/overview?year=${encodeURIComponent(year)}`);
      const json = (await res.json()) as ReportOverview & { error?: string };
      if (!res.ok) throw new Error(json.error || 'Gagal memuat laporan.');
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat statistik.');
    } finally {
      setLoading(false);
    }
  }, [year]);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  function exportAnnualPDF() {
    if (!data) return;
    exportTableToPDF({
      orgName: orgConfig.orgName,
      title: `Laporan Rekapitulasi Organisasi Tahun ${data.year}`,
      subtitle: 'Ringkasan keanggotaan, kegiatan, keuangan, inventaris, dan administrasi',
      columns: ['Kategori Laporan', 'Rincian', 'Jumlah / Nilai'],
      rows: [
        ...data.membersByDivision.map((d) => ['Keanggotaan', d.divisionName, `${d.active} aktif / ${d.total} total`]),
        ...data.activityByStatus.map((a) => ['Kegiatan', a.status, `${a.count} kegiatan (${formatRupiah(a.totalBudget)})`]),
        ...data.financeByCategory.map((f) => ['Keuangan', `${f.type} - ${f.category}`, formatRupiah(f.total)]),
        ...data.inventoryConditions.map((i) => ['Inventaris', `Kondisi ${i.condition}`, `${i.itemCount} jenis (${i.totalUnits} unit)`]),
        ...data.letterSummary.map((l) => ['Administrasi Surat', `Surat ${l.direction}`, `${l.count} dokumen`]),
      ],
      filename: `laporan-organisasi-${data.year}`,
    });
  }

  function exportAnnualExcel() {
    if (!data) return;
    exportTableToExcel({
      sheetName: `Laporan ${data.year}`,
      title: `Laporan Rekapitulasi ${orgConfig.orgName} (${data.year})`,
      columns: ['Modul', 'Kategori / Nama', 'Statistik'],
      rows: [
        ...data.membersByDivision.map((d) => ['Anggota', d.divisionName, `${d.active} aktif / ${d.total} total`]),
        ...data.activityByStatus.map((a) => ['Kegiatan', a.status, `${a.count} kegiatan`]),
        ...data.financeByCategory.map((f) => ['Keuangan', `${f.type} - ${f.category}`, f.total]),
        ...data.memberActivityRank.map((m) => ['Keaktifan Anggota', `${m.memberCode} ${m.fullName}`, m.activityScore]),
      ],
      filename: `laporan-organisasi-${data.year}`,
    });
  }

  return (
    <div className="space-y-5">
      <div className="bg-white border border-[#E4E2DC] rounded-lg p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="text-xs font-semibold text-[#5C6770]">Periode Tahun:</span>
          <Select value={year} onChange={(e) => setYear(e.target.value)} className="w-28">
            {yearOptions.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </Select>
        </div>
        {can('reports:export') && data && (
          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" size="sm" onClick={exportAnnualExcel}>
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Ekspor Excel
            </Button>
            <Button type="button" variant="primary" size="sm" onClick={exportAnnualPDF}>
              <Download className="w-3.5 h-3.5" />
              Ekspor PDF
            </Button>
          </div>
        )}
      </div>

      {loading ? (
        <LoadingState rows={6} />
      ) : error || !data ? (
        <ErrorState message={error || 'Laporan gagal dimuat.'} onRetry={loadReports} />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="bg-white border border-[#E4E2DC] rounded-lg p-5">
            <h3 className="font-display text-base font-semibold text-[#182026] mb-3">
              Statistik Keanggotaan per Bidang
            </h3>
            <div className="divide-y divide-[#E4E2DC]">
              {data.membersByDivision.length === 0 ? (
                <p className="text-xs text-[#5C6770] py-4">Belum ada data anggota terdaftar.</p>
              ) : (
                data.membersByDivision.map((d) => (
                  <div key={d.divisionName} className="py-2.5 flex items-center justify-between text-sm">
                    <span className="text-[#182026]">{d.divisionName}</span>
                    <span className="font-mono tabular-nums text-xs font-semibold text-[#1E3A34]">
                      {d.active} aktif / {d.total} total
                    </span>
                  </div>
                ))
              )}
            </div>
          </section>

          <section className="bg-white border border-[#E4E2DC] rounded-lg p-5">
            <h3 className="font-display text-base font-semibold text-[#182026] mb-3">
              Statistik Kegiatan ({data.year})
            </h3>
            <div className="divide-y divide-[#E4E2DC]">
              {data.activityByStatus.length === 0 ? (
                <p className="text-xs text-[#5C6770] py-4">Belum ada kegiatan pada tahun ini.</p>
              ) : (
                data.activityByStatus.map((a) => (
                  <div key={a.status} className="py-2.5 flex items-center justify-between text-sm">
                    <span className="capitalize text-[#182026]">{a.status.replace('_', ' ')}</span>
                    <span className="font-mono tabular-nums text-xs">
                      <strong>{a.count}</strong> kegiatan · {formatRupiah(a.totalBudget)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </section>

          <section className="bg-white border border-[#E4E2DC] rounded-lg p-5">
            <h3 className="font-display text-base font-semibold text-[#182026] mb-3">
              Rekap Keuangan per Kategori ({data.year})
            </h3>
            <div className="divide-y divide-[#E4E2DC]">
              {data.financeByCategory.length === 0 ? (
                <p className="text-xs text-[#5C6770] py-4">Belum ada transaksi keuangan pada tahun ini.</p>
              ) : (
                data.financeByCategory.map((f, idx) => (
                  <div key={idx} className="py-2.5 flex items-center justify-between text-sm">
                    <span className="text-[#182026]">
                      {f.category} <span className="text-xs text-[#5C6770]">({f.type})</span>
                    </span>
                    <span
                      className={`font-mono tabular-nums font-semibold ${
                        f.type === 'pemasukan' ? 'text-[#15803D]' : 'text-[#B91C1C]'
                      }`}
                    >
                      {f.type === 'pemasukan' ? '+' : '-'}
                      {formatRupiah(f.total)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </section>

          <section className="bg-white border border-[#E4E2DC] rounded-lg p-5">
            <h3 className="font-display text-base font-semibold text-[#182026] mb-3">
              Inventaris & Administrasi Surat
            </h3>
            <div className="divide-y divide-[#E4E2DC]">
              {data.inventoryConditions.length === 0 && data.letterSummary.length === 0 ? (
                <p className="text-xs text-[#5C6770] py-4">
                  Belum ada catatan inventaris atau arsip surat pada tahun ini.
                </p>
              ) : (
                <>
                  {data.inventoryConditions.map((i) => (
                    <div key={i.condition} className="py-2.5 flex items-center justify-between text-sm">
                      <span className="capitalize text-[#182026]">Aset Kondisi {i.condition.replace('_', ' ')}</span>
                      <span className="font-mono tabular-nums text-xs font-semibold">
                        {i.itemCount} jenis · {i.totalUnits} unit
                      </span>
                    </div>
                  ))}
                  {data.letterSummary.map((l) => (
                    <div key={l.direction} className="py-2.5 flex items-center justify-between text-sm">
                      <span className="capitalize text-[#182026]">Surat {l.direction} ({data.year})</span>
                      <span className="font-mono tabular-nums text-xs font-semibold">{l.count} surat</span>
                    </div>
                  ))}
                </>
              )}
            </div>
          </section>

          <section className="lg:col-span-2 bg-white border border-[#E4E2DC] rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E4E2DC]">
              <h3 className="font-display text-base font-semibold text-[#182026]">
                Peringkat Keaktifan Anggota
              </h3>
            </div>
            {data.memberActivityRank.length === 0 ? (
              <p className="p-5 text-xs text-[#5C6770] text-center">
                Belum ada anggota terdaftar untuk diperingkatkan.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-[#E4E2DC] bg-[#FAF9F6] text-[11px] font-semibold text-[#5C6770]">
                      <th className="py-2.5 px-4">Kode</th>
                      <th className="py-2.5 px-4">Nama Lengkap</th>
                      <th className="py-2.5 px-4">Jabatan</th>
                      <th className="py-2.5 px-4 text-right">Skor Keaktifan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E4E2DC]">
                    {data.memberActivityRank.map((m) => (
                      <tr key={m.memberCode}>
                        <td className="py-2.5 px-4 font-mono text-xs text-[#5C6770]">{m.memberCode}</td>
                        <td className="py-2.5 px-4 font-medium text-[#182026]">{m.fullName}</td>
                        <td className="py-2.5 px-4 text-xs text-[#5C6770]">{m.positionTitle}</td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-[#1E3A34]">
                          {m.activityScore}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
