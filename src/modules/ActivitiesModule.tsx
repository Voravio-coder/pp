import React, { useCallback, useEffect, useState } from 'react';
import {
  Calendar,
  FileSpreadsheet,
  List,
  MapPin,
  Pencil,
  Plus,
  Trash2,
  Users,
  Wallet,
} from 'lucide-react';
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
  Tabs,
  Textarea,
  useToast,
} from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { formatDateTimeId, formatRupiah } from '../lib/export';
import { authFetch } from '../lib/firebase';
import { getJakartaToday } from '../shared/datetime';
import { AgendaDetailWorkspace } from './AgendaDetailWorkspace';

interface ActivityItem {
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
  status:
    | 'draft'
    | 'direncanakan'
    | 'menunggu_persetujuan'
    | 'berlangsung'
    | 'menunggu_penyelesaian_laporan'
    | 'selesai'
    | 'dibatalkan';
  coverImageUrl: string | null;
  reportSummary: string | null;
  participantCount: number;
  presentCount: number;
  totalIncome: number;
  totalExpense: number;
  remainingBalance: number;
  sheetsSyncStatus: string;
}

interface MemberOpt {
  id: number;
  fullName: string;
  memberCode: string;
}

interface DivisionOpt {
  id: number;
  name: string;
}

const STATUS_META: Record<
  string,
  { label: string; tone: 'neutral' | 'info' | 'warning' | 'success' | 'danger' }
> = {
  draft: { label: 'Draft', tone: 'neutral' },
  direncanakan: { label: 'Direncanakan', tone: 'info' },
  menunggu_persetujuan: { label: 'Menunggu Persetujuan', tone: 'warning' },
  berlangsung: { label: 'Berlangsung', tone: 'success' },
  menunggu_penyelesaian_laporan: { label: 'Menunggu Laporan', tone: 'warning' },
  selesai: { label: 'Selesai', tone: 'success' },
  dibatalkan: { label: 'Dibatalkan', tone: 'danger' },
};

function makeEmptyAct() {
  const today = getJakartaToday();
  return {
    title: '',
    description: '',
    category: 'Sosial',
    location: '',
    startDate: today,
    startTime: '08:00',
    endDate: today,
    endTime: '12:00',
    picMemberId: '',
    divisionId: '',
    budgetPlanned: '1000000',
    contributionPerPerson: '50000',
    paymentDeadline: today,
    targetParticipants: '20',
    status: 'direncanakan' as ActivityItem['status'],
    coverImageUrl: '',
    reportSummary: '',
  };
}

export function ActivitiesModule({
  selectedActivityId,
  onSelectActivity,
}: {
  selectedActivityId?: number | null;
  onSelectActivity?: (id: number | null) => void;
}) {
  const { can } = useAuth();
  const { showToast } = useToast();

  const [activities, setActivities] = useState<ActivityItem[]>([]);
  const [members, setMembers] = useState<MemberOpt[]>([]);
  const [divisions, setDivisions] = useState<DivisionOpt[]>([]);
  const [viewMode, setViewMode] = useState<'list' | 'calendar' | 'completed'>('list');
  const [statusFilter, setStatusFilter] = useState('semua');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [internalSelectedId, setInternalSelectedId] = useState<number | null>(null);
  const activeDetailId = selectedActivityId !== undefined ? selectedActivityId : internalSelectedId;
  const setActiveDetailId = (id: number | null) => {
    if (onSelectActivity) onSelectActivity(id);
    else setInternalSelectedId(id);
  };

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<ActivityItem | null>(null);
  const [form, setForm] = useState(makeEmptyAct);
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<ActivityItem | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (statusFilter !== 'semua') params.set('status', statusFilter);
      if (search.trim()) params.set('search', search.trim());

      const [actRes, memRes, divRes] = await Promise.all([
        authFetch(`/api/activities?${params.toString()}`),
        authFetch('/api/members?limit=100'),
        authFetch('/api/divisions'),
      ]);

      const actJson = (await actRes.json()) as { activities: ActivityItem[]; error?: string };
      if (!actRes.ok) throw new Error(actJson.error || 'Gagal memuat kegiatan.');
      setActivities(actJson.activities);

      if (memRes.ok) {
        const mJson = (await memRes.json()) as { members: MemberOpt[] };
        setMembers(mJson.members);
      }
      if (divRes.ok) {
        const dJson = (await divRes.json()) as { divisions: DivisionOpt[] };
        setDivisions(dJson.divisions);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat kegiatan.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, search]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  function openCreate() {
    setEditing(null);
    setForm(makeEmptyAct());
    setFormOpen(true);
  }

  function openEdit(act: ActivityItem) {
    setEditing(act);
    setForm({
      title: act.title,
      description: act.description,
      category: act.category,
      location: act.location,
      startDate: act.startAt.slice(0, 10),
      startTime: act.startAt.slice(11, 16) || '08:00',
      endDate: act.endAt.slice(0, 10),
      endTime: act.endAt.slice(11, 16) || '12:00',
      picMemberId: act.picMemberId ? String(act.picMemberId) : '',
      divisionId: act.divisionId ? String(act.divisionId) : '',
      budgetPlanned: String(act.budgetPlanned),
      contributionPerPerson: String(act.contributionPerPerson || 0),
      paymentDeadline: act.paymentDeadline || act.startAt.slice(0, 10),
      targetParticipants: String(act.targetParticipants),
      status: act.status,
      coverImageUrl: act.coverImageUrl || '',
      reportSummary: act.reportSummary || '',
    });
    setFormOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        title: form.title.trim(),
        description: form.description.trim(),
        category: form.category,
        location: form.location.trim(),
        startAt: `${form.startDate}T${form.startTime || '08:00'}`,
        endAt: `${form.endDate}T${form.endTime || '12:00'}`,
        picMemberId: form.picMemberId ? Number(form.picMemberId) : null,
        divisionId: form.divisionId ? Number(form.divisionId) : null,
        budgetPlanned: Number(form.budgetPlanned) || 0,
        contributionPerPerson: Number(form.contributionPerPerson) || 0,
        paymentDeadline: form.paymentDeadline || null,
        targetParticipants: Number(form.targetParticipants) || 20,
        status: form.status,
        coverImageUrl: form.coverImageUrl.trim() || null,
        reportSummary: form.reportSummary.trim() || null,
      };
      const res = await authFetch(editing ? `/api/activities/${editing.id}` : '/api/activities', {
        method: editing ? 'PATCH' : 'POST',
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as { activity?: ActivityItem; error?: string };
      if (!res.ok) throw new Error(json.error || 'Gagal menyimpan kegiatan.');

      showToast(
        editing
          ? 'Agenda diperbarui'
          : 'Agenda dibuat — halaman detail & keuangan agenda dibuka otomatis',
        'success',
      );
      setFormOpen(false);
      await loadData();
      if (!editing && json.activity?.id) {
        setActiveDetailId(json.activity.id);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan kegiatan', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    try {
      const res = await authFetch(`/api/activities/${deleteTarget.id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Gagal menghapus kegiatan.');
      showToast('Kegiatan dihapus', 'success');
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus', 'error');
    }
  }

  if (activeDetailId) {
    const matchedAct = activities.find((a) => a.id === activeDetailId);
    return (
      <>
        <AgendaDetailWorkspace
          activityId={activeDetailId}
          backLabel="Kembali ke Daftar Agenda"
          onBack={() => {
            setActiveDetailId(null);
            void loadData();
          }}
          onEditAgenda={matchedAct ? () => openEdit(matchedAct) : undefined}
        />

        <Modal
          open={formOpen}
          onClose={() => setFormOpen(false)}
          title={editing ? `Edit Agenda: ${editing.title}` : 'Buat Agenda Baru'}
        >
          <AgendaFormContent
            form={form}
            setForm={setForm}
            members={members}
            divisions={divisions}
            saving={saving}
            onSubmit={handleSave}
            onCancel={() => setFormOpen(false)}
          />
        </Modal>
      </>
    );
  }

  const activeActivities = activities.filter((a) => a.status !== 'selesai');
  const completedActivities = activities.filter((a) => a.status === 'selesai');
  const displayedActivities = viewMode === 'completed' ? completedActivities : activeActivities;

  return (
    <div className="space-y-5">
      <div className="bg-white border border-[#E4E2DC] rounded-lg p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-2.5 flex-1">
          <SearchBar
            value={search}
            onChange={setSearch}
            placeholder="Cari nama agenda atau lokasi..."
            className="sm:w-68"
          />
          {viewMode !== 'completed' && (
            <Select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="sm:w-52"
              aria-label="Filter status agenda"
            >
              <option value="semua">Semua Status Aktif</option>
              <option value="draft">Draft</option>
              <option value="direncanakan">Direncanakan</option>
              <option value="menunggu_persetujuan">Menunggu Persetujuan</option>
              <option value="berlangsung">Berlangsung</option>
              <option value="menunggu_penyelesaian_laporan">Menunggu Laporan</option>
              <option value="dibatalkan">Dibatalkan</option>
            </Select>
          )}
          <Tabs
            items={[
              { id: 'list', label: 'Daftar Agenda', count: activeActivities.length },
              { id: 'calendar', label: 'Jadwal', count: activeActivities.length },
              { id: 'completed', label: 'Selesai', count: completedActivities.length },
            ]}
            active={viewMode}
            onChange={(nextMode) => {
              setViewMode(nextMode);
              if (nextMode === 'completed') setStatusFilter('semua');
            }}
          />
        </div>

        {can('activities:write') && (
          <Button type="button" size="sm" onClick={openCreate}>
            <Plus className="w-3.5 h-3.5" />
            Buat Agenda Baru
          </Button>
        )}
      </div>

      {loading ? (
        <LoadingState rows={5} />
      ) : error ? (
        <ErrorState message={error} onRetry={loadData} />
      ) : displayedActivities.length === 0 ? (
        <EmptyState
          title={viewMode === 'completed' ? 'Belum ada agenda yang selesai' : 'Belum ada agenda aktif'}
          description={
            viewMode === 'completed'
              ? 'Agenda yang telah diselesaikan beserta laporan akhirnya akan tampil di tab Selesai.'
              : 'Tambahkan agenda kegiatan baru beserta target dana, patungan peserta, dan album dokumentasinya.'
          }
          actionLabel={viewMode !== 'completed' && can('activities:write') ? 'Buat Agenda Baru' : undefined}
          onAction={viewMode !== 'completed' && can('activities:write') ? openCreate : undefined}
        />
      ) : viewMode === 'list' || viewMode === 'completed' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {displayedActivities.map((act) => {
            const meta = STATUS_META[act.status] || { label: act.status, tone: 'neutral' };
            const pct =
              act.budgetPlanned > 0
                ? Math.min(100, Math.round((act.totalIncome / act.budgetPlanned) * 100))
                : 0;
            return (
              <article
                key={act.id}
                className="bg-white border border-[#E4E2DC] rounded-lg overflow-hidden flex flex-col"
              >
                {act.coverImageUrl && (
                  <SafeImage
                    src={act.coverImageUrl}
                    alt={act.title}
                    className="w-full h-44 object-cover border-b border-[#E4E2DC]"
                    fallbackText={act.category}
                  />
                )}
                <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                  <div>
                    <div className="flex items-center justify-between gap-2 text-xs text-[#5C6770]">
                      <span>
                        {act.category} · {act.divisionName || 'Lintas Bidang'}
                      </span>
                      <StatusText tone={meta.tone}>{meta.label}</StatusText>
                    </div>
                    <h3 className="font-display text-base font-bold text-[#182026] mt-2">
                      {act.title}
                    </h3>
                    <p className="text-xs text-[#5C6770] mt-1.5 line-clamp-2 leading-relaxed">
                      {act.description}
                    </p>
                  </div>

                  {/* Live Agenda Financial Mini Strip */}
                  {can('finance:read') && (
                    <div className="bg-[#FAF9F6] border border-[#E4E2DC] rounded-md p-3 space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-[#5C6770]">
                          Terkumpul{' '}
                          <strong className="font-mono tabular-nums text-[#15803D]">
                            {formatRupiah(act.totalIncome)}
                          </strong>
                        </span>
                        <span className="font-mono tabular-nums text-[#182026]">
                          Target {formatRupiah(act.budgetPlanned)} ({pct}%)
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-[#E4E2DC] rounded-full overflow-hidden">
                        <div className="h-full bg-[#1E3A34]" style={{ width: `${pct}%` }} />
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-[#5C6770]">
                        <span className="font-mono tabular-nums">
                          Keluar: {formatRupiah(act.totalExpense)} · Sisa:{' '}
                          <strong className={act.remainingBalance < 0 ? 'text-[#B91C1C]' : 'text-[#182026]'}>
                            {formatRupiah(act.remainingBalance)}
                          </strong>
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <FileSpreadsheet className="w-3 h-3" />
                          {act.sheetsSyncStatus === 'tersinkron' ? 'Sheets OK' : 'Belum Sinkron'}
                        </span>
                      </div>
                    </div>
                  )}

                  <div className="space-y-3 pt-3 border-t border-[#E4E2DC]">
                    <div className="grid grid-cols-2 gap-2 text-xs text-[#5C6770]">
                      <span className="flex items-center gap-1.5 truncate">
                        <Calendar className="w-3.5 h-3.5 shrink-0" />
                        <span className="font-mono tabular-nums truncate">
                          {formatDateTimeId(act.startAt)}
                        </span>
                      </span>
                      <span className="flex items-center gap-1.5 truncate">
                        <MapPin className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{act.location}</span>
                      </span>
                      <span className="flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5 shrink-0" />
                        <span className="font-mono tabular-nums">
                          {act.participantCount} / {act.targetParticipants} peserta
                        </span>
                      </span>
                      <span className="font-mono tabular-nums text-right text-[#182026]">
                        {act.contributionPerPerson > 0
                          ? `Patungan ${formatRupiah(act.contributionPerPerson)}/org`
                          : `Anggaran ${formatRupiah(act.budgetPlanned)}`}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <Button type="button" variant="primary" size="sm" onClick={() => setActiveDetailId(act.id)}>
                        <Wallet className="w-3.5 h-3.5" />
                        {can('activities:write') || can('finance:write') ? 'Kelola Agenda & Keuangan' : 'Lihat Detail & Keuangan'}
                      </Button>
                      {can('activities:write') && (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEdit(act)}
                            className="p-2 rounded text-[#5C6770] hover:text-[#182026] hover:bg-[#F1EFE9] cursor-pointer"
                            aria-label={`Edit ${act.title}`}
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(act)}
                            className="p-2 rounded text-[#5C6770] hover:text-[#B91C1C] hover:bg-[#FEF2F2] cursor-pointer"
                            aria-label={`Hapus ${act.title}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="bg-white border border-[#E4E2DC] rounded-lg divide-y divide-[#E4E2DC]">
          {displayedActivities.map((act) => {
            const meta = STATUS_META[act.status] || { label: act.status, tone: 'neutral' };
            return (
              <div
                key={act.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#FAF9F6]"
              >
                <div className="flex items-start gap-4">
                  <div className="w-16 shrink-0 text-center border border-[#E4E2DC] rounded-md py-1.5 bg-[#F7F6F2]">
                    <p className="font-mono text-xs font-bold text-[#A91D22]">
                      {act.startAt.slice(8, 10)}/{act.startAt.slice(5, 7)}
                    </p>
                    <p className="font-mono text-[11px] text-[#5C6770]">{act.startAt.slice(11, 16)}</p>
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-[#182026]">{act.title}</p>
                    <p className="text-xs text-[#5C6770] mt-0.5">
                      {act.location} · PJ: {act.picName || '-'} · Terkumpul {formatRupiah(act.totalIncome)}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <StatusText tone={meta.tone}>{meta.label}</StatusText>
                  <Button type="button" variant="outline" size="sm" onClick={() => setActiveDetailId(act.id)}>
                    Buka Keuangan
                  </Button>
                  {can('activities:write') && (
                    <>
                      <button
                        type="button"
                        onClick={() => openEdit(act)}
                        className="p-2 rounded text-[#5C6770] hover:text-[#182026] hover:bg-[#F1EFE9] cursor-pointer"
                        aria-label={`Edit ${act.title}`}
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(act)}
                        className="p-2 rounded text-[#5C6770] hover:text-[#B91C1C] hover:bg-[#FEF2F2] cursor-pointer"
                        aria-label={`Hapus ${act.title}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Agenda Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? `Edit Agenda: ${editing.title}` : 'Buat Agenda Baru'}
        subtitle="Pengaturan agenda terintegrasi langsung dengan pencatatan patungan & Uang Kas (WIB)."
      >
        <AgendaFormContent
          form={form}
          setForm={setForm}
          members={members}
          divisions={divisions}
          saving={saving}
          onSubmit={handleSave}
          onCancel={() => setFormOpen(false)}
        />
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Hapus Agenda"
        message={`Hapus agenda "${deleteTarget?.title}"?`}
      />
    </div>
  );
}

function AgendaFormContent({
  form,
  setForm,
  members,
  divisions,
  saving,
  onSubmit,
  onCancel,
}: {
  form: ReturnType<typeof makeEmptyAct>;
  setForm: React.Dispatch<React.SetStateAction<ReturnType<typeof makeEmptyAct>>>;
  members: MemberOpt[];
  divisions: DivisionOpt[];
  saving: boolean;
  onSubmit: (e: React.FormEvent) => void;
  onCancel: () => void;
}) {
  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <FormField label="Nama Agenda" required>
        <Input
          required
          value={form.title}
          onChange={(e) => setForm({ ...form, title: e.target.value })}
          placeholder="Contoh: Bakar-Bakar Bersama"
        />
      </FormField>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <FormField label="Kategori Kegiatan" required>
          <Select
            value={form.category}
            onChange={(e) => setForm({ ...form, category: e.target.value })}
          >
            <option value="Sosial">Sosial</option>
            <option value="Ekonomi Kreatif">Ekonomi Kreatif</option>
            <option value="Lingkungan">Lingkungan</option>
            <option value="Olahraga & Seni">Olahraga & Seni</option>
            <option value="Rapat & Organisasi">Rapat & Organisasi</option>
          </Select>
        </FormField>
        <FormField label="Status Agenda" required>
          <Select
            value={form.status}
            onChange={(e) => setForm({ ...form, status: e.target.value as ActivityItem['status'] })}
          >
            <option value="draft">Draft</option>
            <option value="direncanakan">Direncanakan</option>
            <option value="menunggu_persetujuan">Menunggu Persetujuan</option>
            <option value="berlangsung">Berlangsung</option>
            <option value="menunggu_penyelesaian_laporan">Menunggu Penyelesaian Laporan</option>
            <option value="selesai">Selesai</option>
            <option value="dibatalkan">Dibatalkan</option>
          </Select>
        </FormField>

        <FormField label="Tanggal Mulai (WIB)" required>
          <Input
            type="date"
            required
            value={form.startDate}
            onChange={(e) => setForm({ ...form, startDate: e.target.value })}
          />
        </FormField>
        <FormField label="Tanggal Selesai (WIB)" required>
          <Input
            type="date"
            required
            value={form.endDate}
            onChange={(e) => setForm({ ...form, endDate: e.target.value })}
          />
        </FormField>
        <FormField label="Waktu Mulai (WIB)" required>
          <Input
            type="time"
            required
            value={form.startTime}
            onChange={(e) => setForm({ ...form, startTime: e.target.value })}
          />
        </FormField>
        <FormField label="Waktu Selesai (WIB)" required>
          <Input
            type="time"
            required
            value={form.endTime}
            onChange={(e) => setForm({ ...form, endTime: e.target.value })}
          />
        </FormField>

        <FormField label="Penanggung Jawab">
          <Select
            value={form.picMemberId}
            onChange={(e) => setForm({ ...form, picMemberId: e.target.value })}
          >
            <option value="">Pilih penanggung jawab...</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.fullName}
              </option>
            ))}
          </Select>
        </FormField>
        <FormField label="Bidang Pelaksana">
          <Select
            value={form.divisionId}
            onChange={(e) => setForm({ ...form, divisionId: e.target.value })}
          >
            <option value="">Lintas Bidang</option>
            {divisions.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </Select>
        </FormField>

        <FormField label="Target Peserta (Orang)" required>
          <Input
            type="number"
            min={1}
            required
            value={form.targetParticipants}
            onChange={(e) => setForm({ ...form, targetParticipants: e.target.value })}
            className="font-mono"
          />
        </FormField>
        <FormField label="Target Dana Total (Rp)" required>
          <Input
            type="number"
            min={0}
            required
            value={form.budgetPlanned}
            onChange={(e) => setForm({ ...form, budgetPlanned: e.target.value })}
            className="font-mono"
          />
        </FormField>

        <FormField label="Nominal Patungan / Orang (Rp)" required>
          <Input
            type="number"
            min={0}
            required
            value={form.contributionPerPerson}
            onChange={(e) => setForm({ ...form, contributionPerPerson: e.target.value })}
            className="font-mono"
          />
        </FormField>
        <FormField label="Batas Waktu Pembayaran">
          <Input
            type="date"
            value={form.paymentDeadline}
            onChange={(e) => setForm({ ...form, paymentDeadline: e.target.value })}
          />
        </FormField>
      </div>

      <FormField label="Lokasi Kegiatan" required>
        <Input
          required
          value={form.location}
          onChange={(e) => setForm({ ...form, location: e.target.value })}
          placeholder="Contoh: Lapangan Taman Edelweiss RT 11 / RW 12"
        />
      </FormField>

      <FormField label="Deskripsi Kegiatan" required>
        <Textarea
          required
          rows={3}
          value={form.description}
          onChange={(e) => setForm({ ...form, description: e.target.value })}
        />
      </FormField>

      <FormField label="Dokumentasi / Foto Sampul">
        <FileUploader
          label="Unggah Foto Dokumentasi Agenda"
          accept="image/jpeg,image/png,image/webp"
          currentUrl={form.coverImageUrl}
          onUploaded={(url) => setForm({ ...form, coverImageUrl: url })}
        />
      </FormField>

      <div className="flex justify-end gap-2 pt-3 border-t border-[#E4E2DC]">
        <Button type="button" variant="outline" onClick={onCancel}>
          Batal
        </Button>
        <Button type="submit" loading={saving}>
          Simpan Agenda
        </Button>
      </div>
    </form>
  );
}
