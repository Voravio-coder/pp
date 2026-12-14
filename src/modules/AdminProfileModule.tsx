import React, { useCallback, useEffect, useState } from 'react';
import { KeyRound, ShieldCheck } from 'lucide-react';
import {
  Button,
  ErrorState,
  FileUploader,
  FormField,
  Input,
  LoadingState,
  Modal,
  Pagination,
  SafeImage,
  Select,
  StatusText,
  useToast,
} from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { formatDateTimeId } from '../lib/export';
import { authFetch } from '../lib/firebase';
import { ROLE_DESCRIPTIONS, ROLE_LABELS, USER_ROLES, type UserRole } from '../shared/rbac';

interface UserAccountRow {
  id: number;
  email: string;
  displayName: string;
  role: UserRole;
  avatarUrl: string | null;
  isActive: boolean;
  lastLoginAt: string | null;
}

export function UsersAdminModule() {
  const { user: currentUser } = useAuth();
  const { showToast } = useToast();
  const [users, setUsers] = useState<UserAccountRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [resetModal, setResetModal] = useState<{ email: string; token: string; expiresAt: string } | null>(null);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch('/api/admin/users');
      const json = (await res.json()) as { users: UserAccountRow[]; error?: string };
      if (!res.ok) throw new Error(json.error || 'Gagal memuat pengguna.');
      setUsers(json.users);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat daftar pengguna.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  async function updateRole(target: UserAccountRow, nextRole: UserRole, isActive: boolean) {
    try {
      const res = await authFetch(`/api/admin/users/${target.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ role: nextRole, isActive }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Gagal memperbarui peran.');
      showToast(`Peran ${target.displayName} diperbarui`, 'success');
      await loadUsers();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal ubah peran', 'error');
    }
  }

  async function issueResetCode(target: UserAccountRow) {
    try {
      const res = await authFetch(`/api/admin/users/${target.id}/reset-token`, { method: 'POST' });
      const json = (await res.json()) as { resetToken?: string; expiresAt?: string; error?: string };
      if (!res.ok || !json.resetToken) throw new Error(json.error || 'Gagal menerbitkan kode reset.');
      setResetModal({
        email: target.email,
        token: json.resetToken,
        expiresAt: json.expiresAt || '',
      });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menerbitkan kode', 'error');
    }
  }

  return (
    <div className="space-y-5">
      <div className="bg-white border border-[#E4E2DC] rounded-lg p-5">
        <h2 className="font-display text-base font-bold text-[#182026]">
          Matriks Peran & Hak Akses Pengguna
        </h2>
        <p className="text-xs text-[#5C6770] mt-0.5">
          Setiap peran diverifikasi pada sisi server (API) maupun antarmuka.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mt-4">
          {USER_ROLES.map((r) => (
            <div key={r} className="border border-[#E4E2DC] rounded-md p-3 bg-[#FAF9F6]">
              <p className="text-xs font-bold text-[#182026]">{ROLE_LABELS[r]}</p>
              <p className="text-[11px] text-[#5C6770] mt-1 leading-relaxed">{ROLE_DESCRIPTIONS[r]}</p>
            </div>
          ))}
        </div>
      </div>

      {loading ? (
        <LoadingState rows={5} />
      ) : error ? (
        <ErrorState message={error} onRetry={loadUsers} />
      ) : (
        <div className="bg-white border border-[#E4E2DC] rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-[#E4E2DC] bg-[#FAF9F6] text-[11px] font-semibold text-[#5C6770]">
                  <th className="py-3 px-4">Pengguna</th>
                  <th className="py-3 px-4">Role Organisasi</th>
                  <th className="py-3 px-4">Status Sesi</th>
                  <th className="py-3 px-4">Login Terakhir</th>
                  <th className="py-3 px-4 text-right">Keamanan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E2DC]">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-[#182026]">{u.displayName}</p>
                      <p className="text-xs text-[#5C6770] font-mono">{u.email}</p>
                    </td>
                    <td className="py-3 px-4">
                      <Select
                        value={u.role}
                        disabled={u.id === currentUser?.id}
                        onChange={(e) => updateRole(u, e.target.value as UserRole, u.isActive)}
                        className="w-48 h-9 text-xs"
                      >
                        {USER_ROLES.map((r) => (
                          <option key={r} value={r}>
                            {ROLE_LABELS[r]}
                          </option>
                        ))}
                      </Select>
                    </td>
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        disabled={u.id === currentUser?.id}
                        onClick={() => updateRole(u, u.role, !u.isActive)}
                        className="cursor-pointer disabled:opacity-50"
                      >
                        <StatusText tone={u.isActive ? 'success' : 'danger'}>
                          {u.isActive ? 'Aktif' : 'Dinonaktifkan'}
                        </StatusText>
                      </button>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-[#5C6770]">
                      {formatDateTimeId(u.lastLoginAt)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <Button type="button" variant="outline" size="sm" onClick={() => issueResetCode(u)}>
                        <KeyRound className="w-3.5 h-3.5" />
                        Kode Reset
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal
        open={Boolean(resetModal)}
        onClose={() => setResetModal(null)}
        title="Kode Reset Kata Sandi Sementara"
        maxWidth="max-w-md"
      >
        {resetModal && (
          <div className="space-y-3 text-sm">
            <p className="text-xs text-[#5C6770]">
              Berikan kode satu kali pakai ini kepada <strong>{resetModal.email}</strong>. Kode berlaku 30 menit.
            </p>
            <div className="p-4 bg-[#FAF9F6] border border-[#E4E2DC] rounded-md text-center font-mono text-xl font-bold tracking-widest text-[#A91D22]">
              {resetModal.token}
            </div>
            <p className="text-[11px] text-[#5C6770] font-mono">
              Kedaluwarsa: {formatDateTimeId(resetModal.expiresAt)}
            </p>
          </div>
        )}
      </Modal>
    </div>
  );
}

interface AuditRow {
  id: number;
  actorEmail: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string | null;
  details: string;
  ipAddress: string;
  createdAt: string;
}

export function AuditLogsModule() {
  const [logs, setLogs] = useState<AuditRow[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch(`/api/admin/audit-logs?page=${page}&limit=20`);
      const json = (await res.json()) as { logs: AuditRow[]; total: number; error?: string };
      if (!res.ok) throw new Error(json.error || 'Gagal memuat audit log.');
      setLogs(json.logs);
      setTotal(json.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat audit log.');
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  if (loading) return <LoadingState rows={6} />;
  if (error) return <ErrorState message={error} onRetry={loadLogs} />;

  return (
    <div className="bg-white border border-[#E4E2DC] rounded-lg overflow-hidden">
      <div className="px-5 py-4 border-b border-[#E4E2DC]">
        <h2 className="font-display text-base font-bold text-[#182026]">
          Log Audit Aktivitas & Keamanan Sistem
        </h2>
        <p className="text-xs text-[#5C6770] mt-0.5">
          Rekaman perubahan data penting, persetujuan keuangan, unggahan berkas, dan akses peran.
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-[#E4E2DC] bg-[#FAF9F6] text-[11px] font-semibold text-[#5C6770]">
              <th className="py-2.5 px-4">Waktu</th>
              <th className="py-2.5 px-4">Aktor</th>
              <th className="py-2.5 px-4">Aksi</th>
              <th className="py-2.5 px-4">Keterangan</th>
              <th className="py-2.5 px-4">IP</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E4E2DC]">
            {logs.map((l) => (
              <tr key={l.id}>
                <td className="py-2.5 px-4 font-mono whitespace-nowrap text-[#5C6770]">
                  {formatDateTimeId(l.createdAt)}
                </td>
                <td className="py-2.5 px-4">
                  <p className="font-medium text-[#182026]">{l.actorEmail}</p>
                  <p className="text-[11px] text-[#5C6770]">{l.actorRole}</p>
                </td>
                <td className="py-2.5 px-4 font-mono font-semibold text-[#1E3A34]">{l.action}</td>
                <td className="py-2.5 px-4 text-[#182026]">{l.details}</td>
                <td className="py-2.5 px-4 font-mono text-[#5C6770]">{l.ipAddress}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="px-4 pb-4">
        <Pagination page={page} limit={20} total={total} onPageChange={setPage} />
      </div>
    </div>
  );
}

export function OrgSettingsModule() {
  const { refreshSession } = useAuth();
  const { showToast } = useToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    orgName: '',
    subUnit: '',
    district: '',
    city: '',
    activePeriod: '',
    address: '',
    contactEmail: '',
    contactPhone: '',
    allowRegistration: false,
    emblemUrl: '',
  });

  useEffect(() => {
    void (async () => {
      try {
        const res = await authFetch('/api/settings');
        const json = (await res.json()) as { settings: typeof form | null };
        if (res.ok && json.settings) {
          setForm(json.settings);
        }
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await authFetch('/api/settings', {
        method: 'PATCH',
        body: JSON.stringify(form),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Gagal menyimpan pengaturan.');
      showToast('Pengaturan organisasi disimpan', 'success');
      await refreshSession();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan', 'error');
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <LoadingState rows={5} />;

  return (
    <form onSubmit={handleSave} className="bg-white border border-[#E4E2DC] rounded-lg p-6 max-w-3xl space-y-5">
      <div>
        <h2 className="font-display text-lg font-bold text-[#182026]">Identitas & Konfigurasi Organisasi</h2>
        <p className="text-xs text-[#5C6770] mt-0.5">
          Informasi ini tampil pada header aplikasi, kop surat resmi, dan ekspor laporan PDF.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <FormField label="Nama Karang Taruna" required>
          <Input required value={form.orgName} onChange={(e) => setForm({ ...form, orgName: e.target.value })} />
        </FormField>
        <FormField label="Unit Wilayah / Kelurahan" required>
          <Input required value={form.subUnit} onChange={(e) => setForm({ ...form, subUnit: e.target.value })} />
        </FormField>
        <FormField label="Kecamatan" required>
          <Input required value={form.district} onChange={(e) => setForm({ ...form, district: e.target.value })} />
        </FormField>
        <FormField label="Kota / Kabupaten" required>
          <Input required value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
        </FormField>
        <FormField label="Periode Kepengurusan Aktif" required>
          <Input required value={form.activePeriod} onChange={(e) => setForm({ ...form, activePeriod: e.target.value })} />
        </FormField>
        <FormField label="Telepon Sekretariat" required>
          <Input required value={form.contactPhone} onChange={(e) => setForm({ ...form, contactPhone: e.target.value })} />
        </FormField>
        <FormField label="Email Resmi" required>
          <Input type="email" required value={form.contactEmail} onChange={(e) => setForm({ ...form, contactEmail: e.target.value })} />
        </FormField>
        <FormField label="Logo / Lambang Organisasi">
          <FileUploader
            label="Unggah Logo Baru"
            accept="image/jpeg,image/png,image/webp"
            currentUrl={form.emblemUrl}
            onUploaded={(url) => setForm({ ...form, emblemUrl: url })}
          />
        </FormField>
      </div>

      <FormField label="Alamat Sekretariat" required>
        <Input required value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
      </FormField>

      <label className="flex items-center gap-2.5 p-3 bg-[#FAF9F6] border border-[#E4E2DC] rounded-md text-xs text-[#182026] cursor-pointer">
        <input
          type="checkbox"
          checked={form.allowRegistration}
          onChange={(e) => setForm({ ...form, allowRegistration: e.target.checked })}
        />
        <span>Izinkan pendaftaran akun anggota mandiri melalui halaman login</span>
      </label>

      <div className="pt-2">
        <Button type="submit" loading={saving}>
          Simpan Pengaturan
        </Button>
      </div>
    </form>
  );
}

export function ProfileModule() {
  const { user, hasPassword, permissions, loginHistory, refreshSession } = useAuth();
  const { showToast } = useToast();

  const [displayName, setDisplayName] = useState(user?.displayName || '');
  const [avatarUrl, setAvatarUrl] = useState(user?.avatarUrl || '');
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [savingPwd, setSavingPwd] = useState(false);

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const res = await authFetch('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({ displayName: displayName.trim(), avatarUrl: avatarUrl.trim() || null }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Gagal memperbarui profil.');
      showToast('Profil Anda diperbarui', 'success');
      await refreshSession();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memperbarui profil', 'error');
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setSavingPwd(true);
    try {
      const res = await authFetch('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({
          currentPassword: hasPassword ? currentPassword : undefined,
          newPassword,
        }),
      });
      const json = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) throw new Error(json.error || 'Gagal memperbarui kata sandi.');
      showToast(json.message || 'Kata sandi diperbarui', 'success');
      setCurrentPassword('');
      setNewPassword('');
      await refreshSession();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memperbarui sandi', 'error');
    } finally {
      setSavingPwd(false);
    }
  }

  if (!user) return null;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <div className="lg:col-span-6 space-y-6">
        <form onSubmit={handleSaveProfile} className="bg-white border border-[#E4E2DC] rounded-lg p-5 space-y-4">
          <div className="flex items-center gap-4 pb-4 border-b border-[#E4E2DC]">
            <SafeImage
              src={avatarUrl || user.avatarUrl}
              alt={user.displayName}
              className="w-14 h-14 rounded-lg object-cover border border-[#E4E2DC]"
              fallbackText={user.displayName}
            />
            <div>
              <h2 className="font-display text-base font-bold text-[#182026]">{user.displayName}</h2>
              <p className="text-xs text-[#5C6770] font-mono">{user.email}</p>
              <div className="mt-1">
                <StatusText tone="info">{ROLE_LABELS[user.role]}</StatusText>
              </div>
            </div>
          </div>

          <FormField label="Nama Tampilan" required>
            <Input required value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
          </FormField>

          <FormField label="Foto Profil">
            <FileUploader
              label="Unggah Foto Profil"
              accept="image/jpeg,image/png,image/webp"
              currentUrl={avatarUrl}
              onUploaded={(url) => setAvatarUrl(url)}
            />
          </FormField>

          <Button type="submit" loading={savingProfile}>
            Simpan Profil
          </Button>
        </form>

        <form onSubmit={handleChangePassword} className="bg-white border border-[#E4E2DC] rounded-lg p-5 space-y-4">
          <div>
            <h3 className="font-display text-base font-bold text-[#182026]">
              {hasPassword ? 'Ubah Kata Sandi Akun' : 'Atur Kata Sandi Lokal'}
            </h3>
            <p className="text-xs text-[#5C6770] mt-0.5">
              {hasPassword
                ? 'Kata sandi diamankan menggunakan hashing scrypt di server.'
                : 'Opsional: tambahkan kata sandi agar Anda juga dapat masuk menggunakan email.'}
            </p>
          </div>

          {hasPassword && (
            <FormField label="Kata Sandi Saat Ini" required>
              <Input
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
              />
            </FormField>
          )}
          <FormField label="Kata Sandi Baru" required hint="Minimal 8 karakter">
            <Input
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
          </FormField>
          <Button type="submit" variant="secondary" loading={savingPwd}>
            Simpan Kata Sandi
          </Button>
        </form>
      </div>

      <div className="lg:col-span-6 space-y-6">
        <section className="bg-white border border-[#E4E2DC] rounded-lg p-5">
          <div className="flex items-center gap-2 mb-3">
            <ShieldCheck className="w-4 h-4 text-[#1E3A34]" />
            <h3 className="font-display text-base font-bold text-[#182026]">
              Hak Akses Aktif ({ROLE_LABELS[user.role]})
            </h3>
          </div>
          <p className="text-xs text-[#5C6770] mb-3">{ROLE_DESCRIPTIONS[user.role]}</p>
          <div className="flex flex-wrap gap-1.5">
            {Array.from(permissions).map((perm) => (
              <span
                key={perm}
                className="font-mono text-[11px] px-2 py-0.5 bg-[#F7F6F2] border border-[#E4E2DC] rounded text-[#182026]"
              >
                {perm}
              </span>
            ))}
          </div>
        </section>

        <section className="bg-white border border-[#E4E2DC] rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E4E2DC]">
            <h3 className="font-display text-base font-bold text-[#182026]">Riwayat Login & Sesi</h3>
          </div>
          <div className="divide-y divide-[#E4E2DC]">
            {loginHistory.length === 0 ? (
              <p className="p-5 text-xs text-[#5C6770]">Belum ada catatan login.</p>
            ) : (
              loginHistory.map((h) => (
                <div key={h.id} className="px-5 py-3 flex items-center justify-between gap-3 text-xs">
                  <div>
                    <p className="font-semibold text-[#182026] capitalize">
                      Metode {h.loginMethod} · {h.ipAddress}
                    </p>
                    <p className="text-[#5C6770] truncate max-w-[260px]">{h.userAgent}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <StatusText tone={h.status === 'success' ? 'success' : 'danger'}>
                      {h.status === 'success' ? 'Berhasil' : 'Gagal'}
                    </StatusText>
                    <p className="font-mono text-[11px] text-[#5C6770] mt-0.5">
                      {formatDateTimeId(h.createdAt)}
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
