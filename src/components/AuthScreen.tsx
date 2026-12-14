import React, { useState } from 'react';
import { Lock, Mail, ShieldCheck, UserPlus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { Button, FormField, Input, SafeImage, Tabs, useToast } from './ui';

type AuthMode = 'login' | 'register' | 'reset';

export function AuthScreen() {
  const { orgConfig, loginGoogle, loginLocal, registerLocal } = useAuth();
  const { showToast } = useToast();

  const [mode, setMode] = useState<AuthMode>('login');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');

  async function handleGoogleLogin() {
    setErrorMsg(null);
    setBusy(true);
    try {
      await loginGoogle();
      showToast('Berhasil masuk ke sistem', 'success');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Autentikasi Google dibatalkan atau gagal.');
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setBusy(true);
    try {
      if (mode === 'login') {
        await loginLocal(email, password);
        showToast('Selamat datang kembali', 'success');
      } else if (mode === 'register') {
        await registerLocal(displayName, email, password);
        showToast('Pendaftaran berhasil', 'success');
      } else {
        const res = await fetch('/api/auth/reset-password', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'SaktiTaruna',
          },
          body: JSON.stringify({ email, token: resetToken, newPassword }),
        });
        const data = (await res.json()) as { message?: string; error?: string };
        if (!res.ok) throw new Error(data.error || 'Gagal mengatur ulang kata sandi.');
        showToast(data.message || 'Kata sandi diperbarui', 'success');
        setMode('login');
        setPassword('');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Terjadi kesalahan saat memproses permintaan.');
    } finally {
      setBusy(false);
    }
  }

  const tabItems: Array<{ id: AuthMode; label: string }> = [
    { id: 'login', label: 'Masuk Email' },
    ...(orgConfig.allowRegistration ? [{ id: 'register' as const, label: 'Daftar Anggota' }] : []),
    { id: 'reset', label: 'Reset Sandi' },
  ];

  return (
    <div className="min-h-screen bg-[#F7F6F2] grid grid-cols-1 lg:grid-cols-12">
      {/* Left editorial civic overview */}
      <div className="lg:col-span-7 bg-[#1E3A34] text-white p-8 md:p-12 lg:p-16 flex flex-col justify-between">
        <div>
          <div className="flex items-center gap-3.5">
            <SafeImage
              src={orgConfig.emblemUrl}
              alt={orgConfig.orgName}
              className="w-12 h-12 rounded-lg object-cover border border-white/20 bg-white"
              fallbackText="KR"
            />
            <div>
              <p className="font-display text-lg font-bold tracking-tight">Kumpulan Remaja</p>
              <p className="text-xs text-white/75">
                {orgConfig.orgName} · Periode {orgConfig.activePeriod}
              </p>
            </div>
          </div>

          <div className="mt-12 max-w-xl">
            <p className="text-xs font-medium text-white/70 tracking-wide">
              {orgConfig.subUnit} · {orgConfig.city}
            </p>
            <h1 className="font-display text-3xl md:text-4xl font-bold tracking-tight mt-2 leading-tight">
              Pusat Tata Kelola Organisasi Pemuda yang Transparan dan Terukur
            </h1>
            <p className="text-sm md:text-base text-white/80 mt-4 leading-relaxed">
              Kelola data keanggotaan, struktur kepengurusan, program kerja, pembukuan kas yang akuntabel,
              inventaris aset, persuratan resmi, serta laporan organisasi dalam satu sistem terpadu.
            </p>
          </div>
        </div>

        <div className="mt-10 grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-white/15 pt-8">
          <div>
            <p className="text-sm font-semibold">Keuangan Akuntabel</p>
            <p className="text-xs text-white/70 mt-1">
              Saldo kas dihitung langsung dari transaksi yang terverifikasi & disetujui.
            </p>
          </div>
          <div>
            <p className="text-sm font-semibold">Hak Akses Bertingkat</p>
            <p className="text-xs text-white/70 mt-1">
              7 tingkatan peran pengurus hingga anggota dengan perlindungan data pribadi.
            </p>
          </div>
          <div>
            <p className="text-sm font-semibold">Arsip & Pelaporan</p>
            <p className="text-xs text-white/70 mt-1">
              Ekspor laporan keuangan, kegiatan, dan surat resmi siap cetak PDF & Excel.
            </p>
          </div>
        </div>
      </div>

      {/* Right authentication panel */}
      <div className="lg:col-span-5 flex items-center justify-center p-6 md:p-12">
        <div className="w-full max-w-md bg-white border border-[#E4E2DC] rounded-lg p-6 md:p-8">
          <div className="mb-6">
            <h2 className="font-display text-xl font-bold text-[#182026]">Masuk ke Workspace</h2>
            <p className="text-xs text-[#5C6770] mt-1">
              Gunakan akun Google terdaftar atau kredensial akun organisasi Anda.
            </p>
          </div>

          <Button
            type="button"
            variant="secondary"
            size="lg"
            loading={busy}
            onClick={handleGoogleLogin}
            className="w-full"
          >
            <ShieldCheck className="w-4 h-4" />
            Masuk dengan Google
          </Button>

          <div className="relative my-6">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-[#E4E2DC]" />
            </div>
            <div className="relative flex justify-center text-xs">
              <span className="bg-white px-3 text-[#5C6770]">atau akses akun lokal</span>
            </div>
          </div>

          <div className="mb-5">
            <Tabs items={tabItems} active={mode} onChange={(m) => { setMode(m); setErrorMsg(null); }} />
          </div>

          {errorMsg && (
            <div className="mb-4 p-3 rounded-md bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#B91C1C]">
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <FormField label="Nama Lengkap" required>
                <Input
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Nama lengkap sesuai data anggota"
                />
              </FormField>
            )}

            <FormField label="Alamat Email" required>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#5C6770] absolute left-3 top-1/2 -translate-y-1/2" />
                <Input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nama@email.com"
                  className="pl-9"
                />
              </div>
            </FormField>

            {mode !== 'reset' ? (
              <FormField
                label="Kata Sandi"
                required
                hint={mode === 'register' ? 'Minimal 8 karakter' : undefined}
              >
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#5C6770] absolute left-3 top-1/2 -translate-y-1/2" />
                  <Input
                    type="password"
                    required
                    minLength={mode === 'register' ? 8 : 1}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Masukkan kata sandi"
                    className="pl-9"
                  />
                </div>
              </FormField>
            ) : (
              <>
                <FormField
                  label="Kode Reset dari Administrator"
                  required
                  hint="Minta Super Admin menerbitkan kode reset sementara dari menu Pengguna & Role."
                >
                  <Input
                    type="text"
                    required
                    value={resetToken}
                    onChange={(e) => setResetToken(e.target.value)}
                    placeholder="Contoh: A1B2C3D4E5F6"
                    className="font-mono uppercase"
                  />
                </FormField>
                <FormField label="Kata Sandi Baru" required hint="Minimal 8 karakter">
                  <Input
                    type="password"
                    required
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Kata sandi baru"
                  />
                </FormField>
              </>
            )}

            <Button type="submit" variant="primary" size="lg" loading={busy} className="w-full">
              {mode === 'login' && 'Masuk dengan Email'}
              {mode === 'register' && (
                <>
                  <UserPlus className="w-4 h-4" />
                  Buat Akun Anggota
                </>
              )}
              {mode === 'reset' && 'Perbarui Kata Sandi'}
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}
