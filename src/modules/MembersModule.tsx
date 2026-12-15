import React, { useCallback, useEffect, useState } from 'react';
import {
  Download,
  Eye,
  FileSpreadsheet,
  Pencil,
  Plus,
  Trash2,
  Upload,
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
  Pagination,
  SafeImage,
  SearchBar,
  Select,
  StatusText,
  Textarea,
  useToast,
} from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { exportTableToExcel, exportTableToPDF, formatDateId } from '../lib/export';
import { authFetch } from '../lib/api';
import { getJakartaToday } from '../shared/datetime';

interface Division {
  id: number;
  code: string;
  name: string;
}

interface MemberRow {
  id: number;
  memberCode: string;
  fullName: string;
  gender: 'L' | 'P';
  birthPlace: string;
  birthDate: string;
  address: string;
  phone: string;
  email: string;
  joinDate: string;
  status: 'aktif' | 'cuti' | 'alumni' | 'nonaktif';
  positionTitle: string;
  divisionId: number | null;
  divisionName: string | null;
  photoUrl: string | null;
  activityScore: number;
  bio: string | null;
}

const STATUS_TONE: Record<string, 'success' | 'warning' | 'neutral' | 'danger'> = {
  aktif: 'success',
  cuti: 'warning',
  alumni: 'neutral',
  nonaktif: 'danger',
};

const EMPTY_FORM = {
  memberCode: '',
  fullName: '',
  gender: 'L' as 'L' | 'P',
  birthPlace: '',
  birthDate: '',
  address: '',
  phone: '',
  email: '',
  joinDate: getJakartaToday(),
  status: 'aktif' as 'aktif' | 'cuti' | 'alumni' | 'nonaktif',
  positionTitle: 'Anggota',
  divisionId: '',
  photoUrl: '',
  activityScore: '75',
  bio: '',
};

export function MembersModule() {
  const { can, orgConfig } = useAuth();
  const { showToast } = useToast();

  const [members, setMembers] = useState<MemberRow[]>([]);
  const [divisions, setDivisions] = useState<Division[]>([]);
  const [total, setTotal] = useState(0);
  const [canSeePii, setCanSeePii] = useState(false);
  const [page, setPage] = useState(1);
  const limit = 12;

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('semua');
  const [divisionFilter, setDivisionFilter] = useState('0');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<MemberRow | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const [detailOpen, setDetailOpen] = useState(false);
  const [detailData, setDetailData] = useState<{
    member: MemberRow;
    participations: Array<{
      id: number;
      activityTitle: string;
      startAt: string;
      category: string;
      roleInActivity: string;
      committeeRole: string | null;
      registrationStatus: string;
    }>;
    governanceHistory: Array<{
      id: number;
      termLabel: string;
      roleTitle: string;
      startDate: string;
      endDate: string;
      isCurrent: boolean;
    }>;
  } | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<MemberRow | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState('');

  const loadDivisions = useCallback(async () => {
    const res = await authFetch('/api/divisions');
    if (res.ok) {
      const data = (await res.json()) as { divisions: Division[] };
      setDivisions(data.divisions);
    }
  }, []);

  const loadMembers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: String(limit),
      });
      if (search.trim()) params.set('search', search.trim());
      if (statusFilter !== 'semua') params.set('status', statusFilter);
      if (divisionFilter !== '0') params.set('divisionId', divisionFilter);

      const res = await authFetch(`/api/members?${params.toString()}`);
      const json = (await res.json()) as {
        members: MemberRow[];
        total: number;
        canSeePii: boolean;
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || 'Gagal memuat anggota.');
      setMembers(json.members);
      setTotal(json.total);
      setCanSeePii(json.canSeePii);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data anggota.');
    } finally {
      setLoading(false);
    }
  }, [page, search, statusFilter, divisionFilter]);

  useEffect(() => {
    void loadDivisions();
  }, [loadDivisions]);

  useEffect(() => {
    void loadMembers();
  }, [loadMembers]);

  function openCreate() {
    setEditingMember(null);
    const today = getJakartaToday();
    setForm({
      ...EMPTY_FORM,
      joinDate: today,
      memberCode: `KR-${today.slice(0, 4)}-${String(total + 1).padStart(3, '0')}`,
    });
    setFormOpen(true);
  }

  function openEdit(m: MemberRow) {
    setEditingMember(m);
    setForm({
      memberCode: m.memberCode,
      fullName: m.fullName,
      gender: m.gender,
      birthPlace: m.birthPlace === '-' ? '' : m.birthPlace,
      birthDate: m.birthDate === '-' ? '' : m.birthDate,
      address: m.address.startsWith('Terlindungi') ? '' : m.address,
      phone: m.phone === 'Terlindungi' || m.phone === '-' ? '' : m.phone,
      email: m.email === 'Terlindungi' ? '' : m.email,
      joinDate: m.joinDate,
      status: m.status,
      positionTitle: m.positionTitle || 'Anggota',
      divisionId: m.divisionId ? String(m.divisionId) : '',
      photoUrl: m.photoUrl || '',
      activityScore: String(m.activityScore),
      bio: m.bio || '',
    });
    setFormOpen(true);
  }

  async function openDetail(id: number) {
    try {
      const res = await authFetch(`/api/members/${id}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal memuat detail anggota.');
      setDetailData(json);
      setDetailOpen(true);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat profil', 'error');
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        memberCode: form.memberCode.trim(),
        fullName: form.fullName.trim(),
        gender: form.gender,
        birthPlace: form.birthPlace.trim(),
        birthDate: form.birthDate,
        address: form.address.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        joinDate: form.joinDate,
        status: form.status,
        positionTitle: form.positionTitle.trim(),
        divisionId: form.divisionId ? Number(form.divisionId) : null,
        photoUrl: form.photoUrl.trim() || null,
        activityScore:
          form.activityScore.trim() === ''
            ? 75
            : Math.max(0, Math.min(100, Number(form.activityScore) || 0)),
        bio: form.bio.trim() || null,
      };

      const res = await authFetch(editingMember ? `/api/members/${editingMember.id}` : '/api/members', {
        method: editingMember ? 'PATCH' : 'POST',
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Gagal menyimpan data anggota.');

      showToast(editingMember ? 'Data anggota diperbarui' : 'Anggota baru ditambahkan', 'success');
      setFormOpen(false);
      await loadMembers();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan anggota', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await authFetch(`/api/members/${deleteTarget.id}`, { method: 'DELETE' });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Gagal menghapus anggota.');
      showToast(`Anggota ${deleteTarget.fullName} dihapus`, 'success');
      setDeleteTarget(null);
      await loadMembers();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus anggota', 'error');
    } finally {
      setDeleting(false);
    }
  }

  async function handleBulkImport() {
    try {
      const lines = importText
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);
      if (lines.length === 0) {
        showToast('Masukkan minimal satu nama anggota.', 'error');
        return;
      }

      const today = getJakartaToday();
      const rows = lines.map((line, index) => {
        if (!line.includes(',')) {
          const code = `KR-${today.slice(0, 4)}-${String(total + index + 1).padStart(3, '0')}`;
          return {
            memberCode: code,
            fullName: line,
            gender: 'L' as const,
            joinDate: today,
            status: 'aktif' as const,
            positionTitle: 'Anggota',
          };
        }

        const [memberCode, fullName, gender, birthPlace, birthDate, address, phone, email, positionTitle] =
          line.split(',').map((c) => c.trim());
        const resolvedName = fullName || memberCode;
        const resolvedCode =
          fullName && memberCode
            ? memberCode
            : `KR-${today.slice(0, 4)}-${String(total + index + 1).padStart(3, '0')}`;
        return {
          memberCode: resolvedCode,
          fullName: resolvedName,
          gender: (gender === 'P' ? 'P' : 'L') as 'L' | 'P',
          birthPlace: birthPlace || '-',
          birthDate: birthDate || '2005-01-01',
          address: address || 'Perumahan Taman Edelweiss RT 11 / RW 12',
          phone: phone || '-',
          email: email || '',
          joinDate: today,
          status: 'aktif' as const,
          positionTitle: positionTitle || 'Anggota',
        };
      });

      const res = await authFetch('/api/members/import', {
        method: 'POST',
        body: JSON.stringify({ rows }),
      });
      const json = (await res.json()) as { importedCount?: number; error?: string };
      if (!res.ok) throw new Error(json.error || 'Gagal mengimpor data.');

      showToast(`${json.importedCount ?? 0} anggota berhasil ditambahkan`, 'success');
      setImportOpen(false);
      setImportText('');
      await loadMembers();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Format data tidak valid', 'error');
    }
  }

  function handleExportPDF() {
    exportTableToPDF({
      orgName: orgConfig.orgName,
      title: 'Direktori Anggota Kumpulan Remaja',
      subtitle: `Total ${members.length} anggota ditampilkan`,
      columns: ['Kode', 'Nama Lengkap', 'L/P', 'Jabatan', 'Bidang', 'Status', 'Skor'],
      rows: members.map((m) => [
        m.memberCode,
        m.fullName,
        m.gender,
        m.positionTitle,
        m.divisionName || '-',
        m.status.toUpperCase(),
        `${m.activityScore} pts`,
      ]),
      filename: 'direktori-anggota-kumpulan-remaja',
    });
  }

  function handleExportExcel() {
    exportTableToExcel({
      sheetName: 'Anggota',
      title: `Daftar Anggota ${orgConfig.orgName}`,
      columns: ['Kode Anggota', 'Nama Lengkap', 'Gender', 'Jabatan', 'Bidang', 'Status', 'Telepon', 'Email', 'Bergabung'],
      rows: members.map((m) => [
        m.memberCode,
        m.fullName,
        m.gender,
        m.positionTitle,
        m.divisionName || '-',
        m.status,
        m.phone,
        m.email,
        m.joinDate,
      ]),
      filename: 'direktori-anggota-kumpulan-remaja',
    });
  }

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="bg-white border border-[#E4E2DC] rounded-lg p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-2.5 flex-1">
          <SearchBar
            value={search}
            onChange={(v) => {
              setSearch(v);
              setPage(1);
            }}
            placeholder="Cari nama, nomor anggota, atau jabatan..."
            className="sm:w-72"
          />
          <Select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="sm:w-40"
            aria-label="Filter status anggota"
          >
            <option value="semua">Semua Status</option>
            <option value="aktif">Aktif</option>
            <option value="cuti">Cuti</option>
            <option value="alumni">Alumni</option>
            <option value="nonaktif">Nonaktif</option>
          </Select>
          <Select
            value={divisionFilter}
            onChange={(e) => {
              setDivisionFilter(e.target.value);
              setPage(1);
            }}
            className="sm:w-52"
            aria-label="Filter bidang"
          >
            <option value="0">Semua Bidang</option>
            {divisions.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </Select>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button type="button" variant="outline" size="sm" onClick={handleExportExcel}>
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Excel
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={handleExportPDF}>
            <Download className="w-3.5 h-3.5" />
            PDF
          </Button>
          {can('members:write') && (
            <>
              <Button type="button" variant="outline" size="sm" onClick={() => setImportOpen(true)}>
                <Upload className="w-3.5 h-3.5" />
                Tambah Banyak Nama
              </Button>
              <Button type="button" variant="primary" size="sm" onClick={openCreate}>
                <Plus className="w-3.5 h-3.5" />
                Tambah Anggota
              </Button>
            </>
          )}
        </div>
      </div>

      {!canSeePii && (
        <div className="bg-[#FAF9F6] border border-[#E4E2DC] rounded-lg px-4 py-2.5 text-xs text-[#5C6770]">
          Privasi anggota aktif: nomor telepon, email pribadi, alamat rumah, dan tanggal lahir hanya dapat diakses oleh pengurus inti yang berwenang.
        </div>
      )}

      {loading ? (
        <LoadingState rows={6} />
      ) : error ? (
        <ErrorState message={error} onRetry={loadMembers} />
      ) : members.length === 0 ? (
        <EmptyState
          title="Belum ada anggota yang sesuai"
          description="Ubah kata kunci pencarian atau filter, atau tambahkan anggota baru ke dalam direktori organisasi."
          actionLabel={can('members:write') ? 'Tambah Anggota Pertama' : undefined}
          onAction={can('members:write') ? openCreate : undefined}
        />
      ) : (
        <div className="bg-white border border-[#E4E2DC] rounded-lg overflow-hidden">
          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E4E2DC] bg-[#FAF9F6] text-[11px] font-semibold text-[#5C6770]">
                  <th className="py-3 px-4">Anggota</th>
                  <th className="py-3 px-4">Jabatan & Bidang</th>
                  <th className="py-3 px-4">Kontak</th>
                  <th className="py-3 px-4">Bergabung</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Keaktifan</th>
                  <th className="py-3 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E2DC] text-sm">
                {members.map((m) => (
                  <tr key={m.id} className="hover:bg-[#FAF9F6] transition-colors">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-3">
                        <SafeImage
                          src={m.photoUrl}
                          alt={m.fullName}
                          className="w-9 h-9 rounded-md object-cover border border-[#E4E2DC] shrink-0"
                          fallbackText={m.fullName}
                        />
                        <div className="min-w-0">
                          <p className="font-semibold text-[#182026] truncate">{m.fullName}</p>
                          <p className="text-xs font-mono text-[#5C6770]">{m.memberCode}</p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-medium text-[#182026]">{m.positionTitle}</p>
                      <p className="text-xs text-[#5C6770]">{m.divisionName || 'Umum'}</p>
                    </td>
                    <td className="py-3 px-4 text-xs text-[#5C6770]">
                      <p className="font-mono">{m.phone || '-'}</p>
                      {m.email ? <p className="truncate max-w-[180px]">{m.email}</p> : null}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-xs text-[#5C6770]">
                      {formatDateId(m.joinDate)}
                    </td>
                    <td className="py-3 px-4">
                      <StatusText tone={STATUS_TONE[m.status] || 'neutral'}>
                        {m.status.charAt(0).toUpperCase() + m.status.slice(1)}
                      </StatusText>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-[#1E3A34]">
                      {m.activityScore} pts
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openDetail(m.id)}
                          aria-label={`Lihat profil ${m.fullName}`}
                          className="p-2 rounded hover:bg-[#EFECE5] text-[#5C6770] hover:text-[#182026] cursor-pointer"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        {can('members:write') && (
                          <button
                            type="button"
                            onClick={() => openEdit(m)}
                            aria-label={`Edit ${m.fullName}`}
                            className="p-2 rounded hover:bg-[#EFECE5] text-[#5C6770] hover:text-[#182026] cursor-pointer"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                        )}
                        {can('members:delete') && (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(m)}
                            aria-label={`Hapus ${m.fullName}`}
                            className="p-2 rounded hover:bg-[#FEF2F2] text-[#5C6770] hover:text-[#B91C1C] cursor-pointer"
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

          {/* Mobile List Layout */}
          <div className="md:hidden divide-y divide-[#E4E2DC]">
            {members.map((m) => (
              <div key={m.id} className="p-4 flex items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <SafeImage
                    src={m.photoUrl}
                    alt={m.fullName}
                    className="w-10 h-10 rounded-md object-cover border border-[#E4E2DC] shrink-0"
                    fallbackText={m.fullName}
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#182026] truncate">{m.fullName}</p>
                    <p className="text-xs text-[#5C6770] truncate">
                      {m.positionTitle} · {m.divisionName || 'Umum'}
                    </p>
                    <div className="flex items-center gap-2 mt-1.5">
                      <span className="font-mono text-[11px] text-[#5C6770]">{m.memberCode}</span>
                      <StatusText tone={STATUS_TONE[m.status] || 'neutral'}>{m.status}</StatusText>
                    </div>
                  </div>
                </div>
                <div className="flex flex-col items-end gap-1.5 shrink-0">
                  <Button type="button" variant="outline" size="sm" onClick={() => openDetail(m.id)}>
                    Detail
                  </Button>
                  {(can('members:write') || can('members:delete')) && (
                    <div className="flex items-center gap-1">
                      {can('members:write') && (
                        <button
                          type="button"
                          onClick={() => openEdit(m)}
                          aria-label={`Edit ${m.fullName}`}
                          className="p-1.5 rounded border border-[#E4E2DC] text-[#5C6770] hover:text-[#182026] cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {can('members:delete') && (
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(m)}
                          aria-label={`Hapus ${m.fullName}`}
                          className="p-1.5 rounded border border-[#E4E2DC] text-[#5C6770] hover:text-[#B91C1C] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="px-4 pb-4">
            <Pagination page={page} limit={limit} total={total} onPageChange={setPage} />
          </div>
        </div>
      )}

      {/* Create / Edit Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingMember ? `Edit Data: ${editingMember.fullName}` : 'Tambah Anggota Kumpulan Remaja'}
        subtitle="Untuk anggota biasa cukup isi Nama Lengkap — data lainnya boleh dikosongkan dan dilengkapi nanti."
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Nama Lengkap" required>
              <Input
                required
                minLength={2}
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                placeholder="Contoh: Dimas Pratama"
              />
            </FormField>
            <FormField label="Posisi / Status Peran">
              <Input
                value={form.positionTitle}
                onChange={(e) => setForm({ ...form, positionTitle: e.target.value })}
                placeholder="Anggota (default untuk anggota biasa)"
              />
            </FormField>
            <FormField label="Nomor Identitas Anggota">
              <Input
                value={form.memberCode}
                onChange={(e) => setForm({ ...form, memberCode: e.target.value })}
                className="font-mono"
                placeholder="Otomatis jika dikosongkan"
              />
            </FormField>
            <FormField label="Jenis Kelamin">
              <Select
                value={form.gender}
                onChange={(e) => setForm({ ...form, gender: e.target.value as 'L' | 'P' })}
              >
                <option value="L">Laki-laki</option>
                <option value="P">Perempuan</option>
              </Select>
            </FormField>
            <FormField label="Status Keanggotaan">
              <Select
                value={form.status}
                onChange={(e) =>
                  setForm({ ...form, status: e.target.value as 'aktif' | 'cuti' | 'alumni' | 'nonaktif' })
                }
              >
                <option value="aktif">Aktif</option>
                <option value="cuti">Cuti</option>
                <option value="alumni">Alumni</option>
                <option value="nonaktif">Nonaktif</option>
              </Select>
            </FormField>
            <FormField label="Bidang / Divisi (Opsional)">
              <Select
                value={form.divisionId}
                onChange={(e) => setForm({ ...form, divisionId: e.target.value })}
              >
                <option value="">Anggota Umum / Tidak Terikat Bidang</option>
                {divisions.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField label="Nomor Telepon / WA (Opsional)">
              <Input
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="Opsional"
              />
            </FormField>
            <FormField label="Email (Opsional)">
              <Input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="Opsional"
              />
            </FormField>
            <FormField label="Tempat Lahir (Opsional)">
              <Input
                value={form.birthPlace}
                onChange={(e) => setForm({ ...form, birthPlace: e.target.value })}
              />
            </FormField>
            <FormField label="Tanggal Lahir (Opsional)">
              <Input
                type="date"
                value={form.birthDate}
                onChange={(e) => setForm({ ...form, birthDate: e.target.value })}
              />
            </FormField>
            <FormField label="Tanggal Bergabung">
              <Input
                type="date"
                value={form.joinDate}
                onChange={(e) => setForm({ ...form, joinDate: e.target.value })}
              />
            </FormField>
            <FormField label="Skor Keaktifan (0-100)">
              <Input
                type="number"
                min={0}
                max={100}
                value={form.activityScore}
                onChange={(e) => setForm({ ...form, activityScore: e.target.value })}
              />
            </FormField>
          </div>

          <FormField label="Alamat Lengkap (Opsional)">
            <Input
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              placeholder="Contoh: Blok C2 No. 14 Taman Edelweiss"
            />
          </FormField>

          <FormField label="Foto Profil Anggota">
            <FileUploader
              label="Unggah Foto Profil"
              accept="image/jpeg,image/png,image/webp"
              currentUrl={form.photoUrl}
              onUploaded={(url) => setForm({ ...form, photoUrl: url })}
            />
          </FormField>

          <FormField label="Catatan / Biodata Singkat">
            <Textarea
              rows={2}
              value={form.bio}
              onChange={(e) => setForm({ ...form, bio: e.target.value })}
            />
          </FormField>

          <div className="flex justify-end gap-2 pt-3 border-t border-[#E4E2DC]">
            <Button type="button" variant="outline" onClick={() => setFormOpen(false)}>
              Batal
            </Button>
            <Button type="submit" loading={saving}>
              Simpan Data Anggota
            </Button>
          </div>
        </form>
      </Modal>

      {/* Member Detail Modal */}
      <Modal
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        title={detailData?.member.fullName || 'Detail Anggota'}
        subtitle={detailData ? `${detailData.member.memberCode} · ${detailData.member.positionTitle}` : ''}
      >
        {detailData && (
          <div className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center gap-4 pb-4 border-b border-[#E4E2DC]">
              <SafeImage
                src={detailData.member.photoUrl}
                alt={detailData.member.fullName}
                className="w-16 h-16 rounded-lg object-cover border border-[#E4E2DC] shrink-0"
                fallbackText={detailData.member.fullName}
              />
              <div className="space-y-1 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusText tone={STATUS_TONE[detailData.member.status] || 'neutral'}>
                    {detailData.member.status.toUpperCase()}
                  </StatusText>
                  <span className="text-xs text-[#5C6770]">
                    {detailData.member.divisionName || 'Umum'} · Skor Keaktifan{' '}
                    <strong className="font-mono text-[#182026]">{detailData.member.activityScore}</strong>
                  </span>
                </div>
                {detailData.member.bio && <p className="text-xs text-[#5C6770]">{detailData.member.bio}</p>}
              </div>
              {can('members:write') && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setDetailOpen(false);
                    openEdit(detailData.member);
                  }}
                >
                  Edit
                </Button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <p className="text-[#5C6770]">Tempat, Tanggal Lahir</p>
                <p className="font-medium text-[#182026] mt-0.5">
                  {detailData.member.birthPlace}, {formatDateId(detailData.member.birthDate)}
                </p>
              </div>
              <div>
                <p className="text-[#5C6770]">Tanggal Bergabung</p>
                <p className="font-medium font-mono text-[#182026] mt-0.5">
                  {formatDateId(detailData.member.joinDate)}
                </p>
              </div>
              <div>
                <p className="text-[#5C6770]">Telepon</p>
                <p className="font-medium font-mono text-[#182026] mt-0.5">{detailData.member.phone}</p>
              </div>
              <div>
                <p className="text-[#5C6770]">Email</p>
                <p className="font-medium text-[#182026] mt-0.5">{detailData.member.email}</p>
              </div>
              <div className="sm:col-span-2">
                <p className="text-[#5C6770]">Alamat</p>
                <p className="font-medium text-[#182026] mt-0.5">{detailData.member.address}</p>
              </div>
            </div>

            <div className="border-t border-[#E4E2DC] pt-4">
              <h4 className="text-xs font-semibold text-[#182026] mb-2">
                Riwayat Kepengurusan ({detailData.governanceHistory.length})
              </h4>
              {detailData.governanceHistory.length === 0 ? (
                <p className="text-xs text-[#5C6770]">Belum ada riwayat jabatan kepengurusan.</p>
              ) : (
                <div className="space-y-2">
                  {detailData.governanceHistory.map((g) => (
                    <div key={g.id} className="text-xs flex items-center justify-between py-1.5 border-b border-[#F1EFE9]">
                      <span className="font-medium text-[#182026]">{g.roleTitle}</span>
                      <span className="font-mono text-[#5C6770]">
                        {g.termLabel} ({g.isCurrent ? 'Aktif' : 'Selesai'})
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="border-t border-[#E4E2DC] pt-4">
              <h4 className="text-xs font-semibold text-[#182026] mb-2">
                Partisipasi Kegiatan ({detailData.participations.length})
              </h4>
              {detailData.participations.length === 0 ? (
                <p className="text-xs text-[#5C6770]">Belum tercatat mengikuti kegiatan.</p>
              ) : (
                <div className="space-y-2">
                  {detailData.participations.map((p) => (
                    <div key={p.id} className="text-xs flex items-center justify-between gap-2 py-1.5 border-b border-[#F1EFE9]">
                      <div>
                        <p className="font-medium text-[#182026]">{p.activityTitle}</p>
                        <p className="text-[#5C6770]">
                          {p.roleInActivity === 'panitia' ? `Panitia (${p.committeeRole || '-'})` : 'Peserta'}
                        </p>
                      </div>
                      <StatusText tone={p.registrationStatus === 'hadir' ? 'success' : 'neutral'}>
                        {p.registrationStatus}
                      </StatusText>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Bulk Quick-Add / CSV Import Modal */}
      <Modal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Tambah Banyak Anggota Sekaligus"
        subtitle="Cukup ketik atau tempel satu nama anggota biasa per baris (atau format CSV lengkap jika ada)."
      >
        <div className="space-y-4">
          <Textarea
            rows={7}
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
            placeholder={'Andi Wijaya\nSiti Rahmawati\nBagas Pratama\nNadia Putri'}
            className="text-sm"
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setImportOpen(false)}>
              Batal
            </Button>
            <Button type="button" onClick={handleBulkImport}>
              Simpan Semua Anggota
            </Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        loading={deleting}
        title="Hapus Data Anggota"
        message={`Apakah Anda yakin ingin menghapus anggota "${deleteTarget?.fullName}" (${deleteTarget?.memberCode}) dari daftar aktif?`}
      />
    </div>
  );
}
