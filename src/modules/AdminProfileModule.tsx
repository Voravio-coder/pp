import React, { useCallback, useEffect, useState } from 'react';
import { Cloud, KeyRound, LogIn, LogOut, RefreshCw, ShieldCheck } from 'lucide-react';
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
import { formatDateTimeId, formatRupiah } from '../lib/export';
import {
  auth,
  authFetch,
  listMyOrgSnapshots,
  signInWithGoogle,
  syncOrgSnapshotToFirestore,
} from '../lib/firebase';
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
          <div className="hidden md:block overflow-x-auto">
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

          {/* Mobile List */}
          <div className="md:hidden divide-y divide-[#E4E2DC]">
            {users.map((u) => (
              <div key={u.id} className="p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#182026] truncate">{u.displayName}</p>
                    <p className="text-xs text-[#5C6770] font-mono truncate">{u.email}</p>
                  </div>
                  <button
                    type="button"
                    disabled={u.id === currentUser?.id}
                    onClick={() => updateRole(u, u.role, !u.isActive)}
                    className="cursor-pointer disabled:opacity-50 shrink-0"
                  >
                    <StatusText tone={u.isActive ? 'success' : 'danger'}>
                      {u.isActive ? 'Aktif' : 'Dinonaktifkan'}
                    </StatusText>
                  </button>
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <Select
                    value={u.role}
                    disabled={u.id === currentUser?.id}
                    onChange={(e) => updateRole(u, e.target.value as UserRole, u.isActive)}
                    className="h-9 text-xs flex-1"
                  >
                    {USER_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {ROLE_LABELS[r]}
                      </option>
                    ))}
                  </Select>
                  <Button type="button" variant="outline" size="sm" onClick={() => issueResetCode(u)}>
                    <KeyRound className="w-3.5 h-3.5" />
                    Kode Reset
                  </Button>
                </div>
                <p className="font-mono text-[11px] text-[#5C6770]">
                  Login terakhir: {formatDateTimeId(u.lastLoginAt)}
                </p>
              </div>
            ))}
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
  const { user, can, loginLocal, loginGoogle, logout, refreshSession } = useAuth();
  const { showToast } = useToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [syncingFirestore, setSyncingFirestore] = useState(false);
  const [snapshots, setSnapshots] = useState<
    Array<{
      id: string;
      orgName: string;
      memberCount: number;
      activityCount: number;
      kasBalance: number;
      summaryNote: string;
      status: string;
    }>
  >([]);
  const [fbEmail, setFbEmail] = useState<string | null>(() => auth.currentUser?.email ?? null);

  const [authTab, setAuthTab] = useState<'login' | 'reset'>('login');
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);

  const [resetEmail, setResetEmail] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [resetNewPassword, setResetNewPassword] = useState('');
  const [resetting, setResetting] = useState(false);

  const [form, setForm] = useState({
    orgName: '',
    subUnit: '',
    district: '',
    city: '',
    activePeriod: '',
    address: '',
    allowRegistration: false,
    emblemUrl: '',
  });

  useEffect(() => {
    void (async () => {
      try {
        const res = await authFetch('/api/settings');
        const json = (await res.json()) as { settings: Partial<typeof form> | null };
        if (res.ok && json.settings) {
          const s = json.settings;
          setForm({
            orgName: s.orgName ?? '',
            subUnit: s.subUnit ?? '',
            district: s.district ?? '',
            city: s.city ?? '',
            activePeriod: s.activePeriod ?? '',
            address: s.address ?? '',
            allowRegistration: false,
            emblemUrl: s.emblemUrl ?? '',
          });
        }
        if (auth.currentUser) {
          setFbEmail(auth.currentUser.email ?? null);
          const list = await listMyOrgSnapshots();
          setSnapshots(list);
        }
      } catch {
        // Ignore non-fatal snapshot fetch failure
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  async function handleOfficerLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoggingIn(true);
    try {
      await loginLocal(loginEmail.trim(), loginPassword);
      setLoginPassword('');
      showToast('Berhasil masuk sebagai pengurus', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Email atau kata sandi tidak valid', 'error');
    } finally {
      setLoggingIn(false);
    }
  }

  async function handleResetPassword(e: React.FormEvent) {
    e.preventDefault();
    setResetting(true);
    try {
      const res = await authFetch('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({
          email: resetEmail.trim(),
          token: resetToken.trim(),
          newPassword: resetNewPassword,
        }),
      });
      const json = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) throw new Error(json.error || 'Gagal mengatur ulang kata sandi.');
      showToast(json.message || 'Kata sandi diperbarui. Silakan login.', 'success');
      setAuthTab('login');
      setLoginEmail(resetEmail.trim());
      setResetToken('');
      setResetNewPassword('');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal reset sandi', 'error');
    } finally {
      setResetting(false);
    }
  }

  async function handleOfficerLogout() {
    await logout();
    setFbEmail(null);
    setSnapshots([]);
    showToast('Sesi pengurus ditutup. Kembali ke mode pengunjung.', 'info');
  }

  async function handleConnectFirebaseGoogle() {
    setSyncingFirestore(true);
    try {
      if (!user) {
        await loginGoogle();
      } else {
        await signInWithGoogle();
      }
      setFbEmail(auth.currentUser?.email ?? null);
      const list = await listMyOrgSnapshots();
      setSnapshots(list);
      showToast('Akun Firebase terhubung', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghubungkan akun Google Firebase', 'error');
    } finally {
      setSyncingFirestore(false);
    }
  }

  async function handleSyncFirestore() {
    setSyncingFirestore(true);
    try {
      let currentFbEmail = auth.currentUser?.email ?? null;
      if (!auth.currentUser) {
        const cred = await signInWithGoogle();
        currentFbEmail = cred.user.email ?? null;
        setFbEmail(currentFbEmail);
      }
      const dashRes = await authFetch('/api/dashboard');
      const dashJson = (await dashRes.json()) as {
        memberStats?: { total: number };
        activityStats?: { total: number };
        financeSummary?: { balance: number } | null;
      };
      await syncOrgSnapshotToFirestore({
        orgName: form.orgName || 'Kumpulan Remaja',
        subUnit: form.subUnit || 'RT 11 / RW 12 Perumahan Taman Edelweiss',
        district: form.district || 'Desa Satria Jaya',
        city: form.city || 'Kabupaten Bekasi',
        activePeriod: form.activePeriod || '2026-2027',
        address: form.address || 'Perumahan Taman Edelweiss RT 11 / RW 12, Desa Satria Jaya, Kabupaten Bekasi',
        memberCount: dashJson.memberStats?.total ?? 0,
        activityCount: dashJson.activityStats?.total ?? 0,
        kasBalance: dashJson.financeSummary?.balance ?? 0,
        summaryNote: `Sinkronisasi oleh ${user?.displayName || currentFbEmail || 'Pengurus'}`,
      });
      const list = await listMyOrgSnapshots();
      setSnapshots(list);
      showToast('Snapshot data berhasil dicadangkan ke Cloud Firestore', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal sinkronisasi ke Firestore', 'error');
    } finally {
      setSyncingFirestore(false);
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await authFetch('/api/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          orgName: form.orgName.trim(),
          subUnit: form.subUnit.trim(),
          district: form.district.trim(),
          city: form.city.trim(),
          activePeriod: form.activePeriod.trim(),
          address: form.address.trim(),
          allowRegistration: false,
          emblemUrl: form.emblemUrl.trim() || null,
        }),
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
    <div className="space-y-6 max-w-4xl">
      {/* Officer Auth Section */}
      {!user ? (
        <section className="bg-white border border-[#E4E2DC] rounded-lg p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-[#E4E2DC] pb-4">
            <div>
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#A91D22] mb-1">
                <ShieldCheck className="w-4 h-4" />
                <span>Akses Pengurus Terdaftar</span>
              </div>
              <h2 className="font-display text-lg font-bold text-[#182026]">
                Login Pengurus Kumpulan Remaja
              </h2>
              <p className="text-xs text-[#5C6770] mt-1 max-w-2xl leading-relaxed">
                Saat ini Anda berada dalam <strong>Mode Pengunjung (Baca-Saja)</strong>. Pengunjung dapat melihat
                seluruh informasi publik tanpa login. Untuk menambah, mengubah, atau menyetujui data, silakan
                masuk menggunakan akun pengurus yang sudah terdaftar.
              </p>
            </div>

            <div className="inline-flex rounded-md border border-[#E4E2DC] bg-[#FAF9F6] p-1 shrink-0 self-start">
              <button
                type="button"
                onClick={() => setAuthTab('login')}
                className={`px-3 py-1.5 text-xs font-semibold rounded cursor-pointer transition-colors ${
                  authTab === 'login' ? 'bg-white text-[#182026] shadow-xs' : 'text-[#5C6770] hover:text-[#182026]'
                }`}
              >
                Masuk Pengurus
              </button>
              <button
                type="button"
                onClick={() => setAuthTab('reset')}
                className={`px-3 py-1.5 text-xs font-semibold rounded cursor-pointer transition-colors ${
                  authTab === 'reset' ? 'bg-white text-[#182026] shadow-xs' : 'text-[#5C6770] hover:text-[#182026]'
                }`}
              >
                Reset Sandi
              </button>
            </div>
          </div>

          {authTab === 'login' ? (
            <form onSubmit={handleOfficerLogin} className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
              <FormField label="Email Pengurus" required>
                <Input
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="ketua@kumpulanremaja1112.or.id"
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                />
              </FormField>
              <FormField label="Kata Sandi" required>
                <Input
                  type="password"
                  required
                  autoComplete="current-password"
                  placeholder="Masukkan kata sandi"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                />
              </FormField>
              <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-3 pt-1">
                <p className="text-[11px] text-[#5C6770]">
                  Pendaftaran akun baru tidak dibuka untuk umum. Hubungi Super Admin bila memerlukan akses atau kode reset.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    loading={syncingFirestore}
                    onClick={handleConnectFirebaseGoogle}
                  >
                    <Cloud className="w-4 h-4" />
                    Masuk Google Admin
                  </Button>
                  <Button type="submit" loading={loggingIn}>
                    <LogIn className="w-4 h-4" />
                    Masuk Pengurus
                  </Button>
                </div>
              </div>
            </form>
          ) : (
            <form onSubmit={handleResetPassword} className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
              <FormField label="Email Pengurus" required>
                <Input
                  type="email"
                  required
                  placeholder="ketua@kumpulanremaja1112.or.id"
                  value={resetEmail}
                  onChange={(e) => setResetEmail(e.target.value)}
                />
              </FormField>
              <FormField label="Kode Reset dari Admin" required>
                <Input
                  required
                  placeholder="Contoh: A1B2C3D4E5F6"
                  value={resetToken}
                  onChange={(e) => setResetToken(e.target.value)}
                  className="font-mono"
                />
              </FormField>
              <FormField label="Kata Sandi Baru" required>
                <Input
                  type="password"
                  required
                  minLength={8}
                  placeholder="Minimal 8 karakter"
                  value={resetNewPassword}
                  onChange={(e) => setResetNewPassword(e.target.value)}
                />
              </FormField>
              <div className="sm:col-span-3 flex justify-end">
                <Button type="submit" loading={resetting}>
                  <KeyRound className="w-4 h-4" />
                  Simpan Kata Sandi Baru
                </Button>
              </div>
            </form>
          )}
        </section>
      ) : (
        <section className="bg-white border border-[#E4E2DC] rounded-lg p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <SafeImage
                src={user.avatarUrl}
                alt={user.displayName}
                className="w-12 h-12 rounded-lg object-cover border border-[#E4E2DC] shrink-0"
                fallbackText={user.displayName}
              />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-display text-base font-bold text-[#182026] truncate">
                    {user.displayName}
                  </h2>
                  <StatusText tone="success">{ROLE_LABELS[user.role]}</StatusText>
                </div>
                <p className="text-xs font-mono text-[#5C6770] truncate">{user.email}</p>
                <p className="text-xs text-[#5C6770] mt-1">{ROLE_DESCRIPTIONS[user.role]}</p>
              </div>
            </div>
            <Button type="button" variant="outline" size="sm" onClick={handleOfficerLogout} className="shrink-0">
              <LogOut className="w-4 h-4" />
              Keluar Pengurus
            </Button>
          </div>

          <div className="pt-4 border-t border-[#E4E2DC] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-xs text-[#5C6770]">
              <Cloud className="w-4 h-4 text-[#1E3A34] shrink-0" />
              <div>
                <p className="font-semibold text-[#182026]">
                  Sinkronisasi Cloud Firestore {fbEmail ? `(${fbEmail})` : ''}
                </p>
                <p className="text-[11px] text-[#5C6770]">
                  Cadangkan ringkasan data Kumpulan Remaja ke database Cloud Firestore.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {!fbEmail && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  loading={syncingFirestore}
                  onClick={handleConnectFirebaseGoogle}
                >
                  Hubungkan Google Firebase
                </Button>
              )}
              <Button
                type="button"
                variant="secondary"
                size="sm"
                loading={syncingFirestore}
                onClick={handleSyncFirestore}
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Cadangkan ke Firestore
              </Button>
            </div>
          </div>

          {snapshots.length > 0 && (
            <div className="bg-[#FAF9F6] border border-[#E4E2DC] rounded-md p-3 space-y-2">
              <p className="text-[11px] font-semibold text-[#5C6770]">
                Riwayat Snapshot Cloud Firestore ({snapshots.length})
              </p>
              <div className="divide-y divide-[#E4E2DC]">
                {snapshots.slice(0, 3).map((s) => (
                  <div key={s.id} className="py-1.5 flex items-center justify-between gap-3 text-xs">
                    <span className="font-mono text-[#182026] truncate">{s.id}</span>
                    <span className="text-[#5C6770] font-mono">
                      {s.memberCount} anggota · {s.activityCount} agenda · {formatRupiah(s.kasBalance)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Organization Identity Section */}
      {can('settings:manage') ? (
        <form onSubmit={handleSave} className="bg-white border border-[#E4E2DC] rounded-lg p-6 space-y-5">
          <div>
            <h2 className="font-display text-lg font-bold text-[#182026]">Identitas & Konfigurasi Organisasi</h2>
            <p className="text-xs text-[#5C6770] mt-0.5">
              Informasi ini tampil pada header aplikasi, kop surat resmi, dan ekspor laporan PDF.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Nama Organisasi" required>
              <Input required value={form.orgName} onChange={(e) => setForm({ ...form, orgName: e.target.value })} />
            </FormField>
            <FormField label="Wilayah / Perumahan" required>
              <Input required value={form.subUnit} onChange={(e) => setForm({ ...form, subUnit: e.target.value })} />
            </FormField>
            <FormField label="Desa / Kecamatan" required>
              <Input required value={form.district} onChange={(e) => setForm({ ...form, district: e.target.value })} />
            </FormField>
            <FormField label="Kota / Kabupaten" required>
              <Input required value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
            </FormField>
            <FormField label="Periode Kepengurusan Aktif" required>
              <Input required value={form.activePeriod} onChange={(e) => setForm({ ...form, activePeriod: e.target.value })} />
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

          <div className="p-3 bg-[#FAF9F6] border border-[#E4E2DC] rounded-md text-xs text-[#5C6770]">
            Akses publik bersifat baca-saja. Pengeditan data hanya dapat dilakukan oleh akun pengurus yang terdaftar.
          </div>

          <div className="pt-2">
            <Button type="submit" loading={saving}>
              Simpan Pengaturan
            </Button>
          </div>
        </form>
      ) : (
        <section className="bg-white border border-[#E4E2DC] rounded-lg p-6 space-y-4">
          <div className="flex items-center gap-4 border-b border-[#E4E2DC] pb-4">
            <SafeImage
              src={form.emblemUrl}
              alt={form.orgName || 'Logo Organisasi'}
              className="w-14 h-14 rounded-full object-cover border border-[#E4E2DC] bg-white shrink-0"
              fallbackText="KR"
            />
            <div>
              <h2 className="font-display text-lg font-bold text-[#182026]">{form.orgName || 'Kumpulan Remaja'}</h2>
              <p className="text-xs text-[#5C6770]">
                {form.subUnit} · {form.district} · {form.city}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <p className="text-[#5C6770]">Periode Kepengurusan</p>
              <p className="font-semibold text-[#182026] mt-0.5">{form.activePeriod}</p>
            </div>
            <div>
              <p className="text-[#5C6770]">Alamat Sekretariat</p>
              <p className="font-medium text-[#182026] mt-0.5">{form.address}</p>
            </div>
          </div>
        </section>
      )}
    </div>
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

  useEffect(() => {
    if (user) {
      setDisplayName(user.displayName || '');
      setAvatarUrl(user.avatarUrl || '');
    }
  }, [user]);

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
