import React, { useCallback, useEffect, useState } from 'react';
import {
  Download,
  FileText,
  Pencil,
  Plus,
  Trash2,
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
  SearchBar,
  Select,
  StatusText,
  Tabs,
  Textarea,
  useToast,
} from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { exportLetterDocument, formatDateId } from '../lib/export';
import { authFetch } from '../lib/firebase';
import { getJakartaToday } from '../shared/datetime';

interface LetterRow {
  id: number;
  direction: 'masuk' | 'keluar';
  letterNumber: string;
  letterDate: string;
  subject: string;
  sender: string;
  recipient: string;
  category: string;
  attachmentUrl: string | null;
  bodyContent: string | null;
  status: 'draf' | 'terkirim' | 'diterima' | 'arsip';
}

const LETTER_TEMPLATES: Record<string, { category: string; subject: string; body: string }> = {
  undangan: {
    category: 'Undangan',
    subject: 'Undangan Rapat Koordinasi Pengurus & Anggota',
    body:
      'Dengan hormat,\n\nSehubungan dengan agenda program kerja Kumpulan Remaja RT 11 / RW 12 Perumahan Taman Edelweiss masa bakti berjalan, kami mengundang Saudara/i untuk menghadiri rapat koordinasi yang akan dilaksanakan pada:\n\nHari / Tanggal : ...\nWaktu          : 19.30 WIB - selesai\nTempat         : Sekretariat / Balai Warga RT 11 RW 12 Taman Edelweiss\nAgenda         : Pembahasan teknis pelaksanaan kegiatan.\n\nMengingat pentingnya agenda tersebut, kehadiran tepat waktu sangat kami harapkan. Atas perhatian dan kerja samanya kami ucapkan terima kasih.',
  },
  izin: {
    category: 'Permohonan',
    subject: 'Permohonan Izin Penggunaan Fasilitas Lingkungan',
    body:
      'Dengan hormat,\n\nDalam rangka mendukung kegiatan kepemudaan dan kemasyarakatan, kami selaku pengurus Kumpulan Remaja RT 11 / RW 12 mengajukan permohonan izin peminjaman/penggunaan fasilitas Balai Warga Taman Edelweiss pada tanggal ... pukul ... WIB.\n\nKami berkomitmen menjaga ketertiban, kebersihan, dan keutuhan sarana selama kegiatan berlangsung.\n\nDemikian permohonan ini kami sampaikan. Atas izin dan dukungannya kami ucapkan terima kasih.',
  },
  tugas: {
    category: 'Keputusan',
    subject: 'Surat Tugas Panitia Pelaksana Kegiatan',
    body:
      'Yang bertanda tangan di bawah ini, Ketua Kumpulan Remaja RT 11 / RW 12 menugaskan kepada pengurus/anggota yang tercantum untuk melaksanakan koordinasi persiapan, logistik, dan pelaporan kegiatan sesuai jadwal yang ditetapkan.\n\nSurat tugas ini berlaku sejak tanggal diterbitkan hingga selesainya laporan pertanggungjawaban kegiatan.',
  },
};

export function LettersModule() {
  const { can, orgConfig } = useAuth();
  const { showToast } = useToast();

  const [direction, setDirection] = useState<'semua' | 'masuk' | 'keluar'>('semua');
  const [search, setSearch] = useState('');
  const [letters, setLetters] = useState<LetterRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<LetterRow | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<LetterRow | null>(null);

  const [form, setForm] = useState({
    direction: 'keluar' as 'masuk' | 'keluar',
    letterNumber: '',
    letterDate: getJakartaToday(),
    subject: '',
    sender: `Sekretariat ${orgConfig.orgName}`,
    recipient: '',
    category: 'Undangan',
    attachmentUrl: '',
    bodyContent: '',
    status: 'terkirim' as LetterRow['status'],
  });

  const loadLetters = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (direction !== 'semua') params.set('direction', direction);
      if (search.trim()) params.set('search', search.trim());
      const res = await authFetch(`/api/letters?${params.toString()}`);
      const json = (await res.json()) as { letters: LetterRow[]; error?: string };
      if (!res.ok) throw new Error(json.error || 'Gagal memuat arsip surat.');
      setLetters(json.letters);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat surat.');
    } finally {
      setLoading(false);
    }
  }, [direction, search]);

  useEffect(() => {
    void loadLetters();
  }, [loadLetters]);

  function openCreate() {
    setEditing(null);
    const num = String(letters.length + 1).padStart(3, '0');
    const today = getJakartaToday();
    const romanMonths = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
    const monthIndex = Math.max(0, Math.min(11, Number(today.slice(5, 7)) - 1));
    const romanMonth = romanMonths[monthIndex] || 'I';
    setForm({
      direction: 'keluar',
      letterNumber: `${num}/KR-TE/${romanMonth}/${today.slice(0, 4)}`,
      letterDate: today,
      subject: '',
      sender: `Sekretariat ${orgConfig.orgName}`,
      recipient: '',
      category: 'Undangan',
      attachmentUrl: '',
      bodyContent: '',
      status: 'terkirim',
    });
    setFormOpen(true);
  }

  function openEdit(l: LetterRow) {
    setEditing(l);
    setForm({
      direction: l.direction,
      letterNumber: l.letterNumber,
      letterDate: l.letterDate,
      subject: l.subject,
      sender: l.sender,
      recipient: l.recipient,
      category: l.category,
      attachmentUrl: l.attachmentUrl || '',
      bodyContent: l.bodyContent || '',
      status: l.status,
    });
    setFormOpen(true);
  }

  function applyTemplate(key: string) {
    const tpl = LETTER_TEMPLATES[key];
    if (!tpl) return;
    setForm((prev) => ({
      ...prev,
      direction: 'keluar',
      category: tpl.category,
      subject: tpl.subject,
      bodyContent: tpl.body,
    }));
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        ...form,
        attachmentUrl: form.attachmentUrl.trim() || null,
        bodyContent: form.bodyContent.trim() || null,
      };
      const res = await authFetch(editing ? `/api/letters/${editing.id}` : '/api/letters', {
        method: editing ? 'PATCH' : 'POST',
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Gagal menyimpan surat.');
      showToast('Arsip surat disimpan', 'success');
      setFormOpen(false);
      await loadLetters();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan surat', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    try {
      const res = await authFetch(`/api/letters/${deleteTarget.id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Gagal menghapus surat.');
      showToast('Surat dihapus dari arsip', 'success');
      setDeleteTarget(null);
      await loadLetters();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus', 'error');
    }
  }

  return (
    <div className="space-y-5">
      <div className="bg-white border border-[#E4E2DC] rounded-lg p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <Tabs
            items={[
              { id: 'semua', label: 'Semua Surat' },
              { id: 'masuk', label: 'Surat Masuk' },
              { id: 'keluar', label: 'Surat Keluar' },
            ]}
            active={direction}
            onChange={setDirection}
          />
          <SearchBar
            value={search}
            onChange={setSearch}
            placeholder="Cari nomor surat, perihal, pengirim..."
            className="w-full sm:w-64"
          />
        </div>
        {can('letters:write') && (
          <Button type="button" size="sm" onClick={openCreate}>
            <Plus className="w-3.5 h-3.5" />
            Catat / Buat Surat
          </Button>
        )}
      </div>

      {loading ? (
        <LoadingState rows={5} />
      ) : error ? (
        <ErrorState message={error} onRetry={loadLetters} />
      ) : letters.length === 0 ? (
        <EmptyState
          title="Belum ada arsip surat"
          description="Catat surat masuk atau terbitkan surat keluar resmi lengkap dengan template organisasi."
        />
      ) : (
        <div className="bg-white border border-[#E4E2DC] rounded-lg divide-y divide-[#E4E2DC]">
          {letters.map((l) => (
            <div key={l.id} className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-[#FAF9F6]">
              <div className="space-y-1 min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <StatusText tone={l.direction === 'masuk' ? 'info' : 'success'}>
                    {l.direction === 'masuk' ? 'Surat Masuk' : 'Surat Keluar'}
                  </StatusText>
                  <span className="font-mono font-semibold text-[#182026]">{l.letterNumber}</span>
                  <span className="text-[#5C6770]">·</span>
                  <span className="font-mono text-[#5C6770]">{formatDateId(l.letterDate)}</span>
                  <span className="text-[#5C6770]">·</span>
                  <span className="text-[#5C6770]">{l.category}</span>
                </div>
                <h3 className="text-sm font-semibold text-[#182026]">{l.subject}</h3>
                <p className="text-xs text-[#5C6770]">
                  Dari: <strong className="text-[#182026]">{l.sender}</strong> · Kepada:{' '}
                  <strong className="text-[#182026]">{l.recipient}</strong>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    exportLetterDocument({
                      orgName: orgConfig.orgName,
                      subUnit: orgConfig.subUnit,
                      address: orgConfig.address || orgConfig.city,
                      letterNumber: l.letterNumber,
                      letterDate: l.letterDate,
                      subject: l.subject,
                      sender: l.sender,
                      recipient: l.recipient,
                      bodyContent: l.bodyContent || l.subject,
                    })
                  }
                >
                  <Download className="w-3.5 h-3.5" />
                  Unduh PDF
                </Button>
                {l.attachmentUrl && (
                  <a
                    href={l.attachmentUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 h-9 px-3 rounded-md border border-[#E4E2DC] text-xs font-medium text-[#182026] hover:bg-[#F1EFE9]"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    Lampiran
                  </a>
                )}
                {can('letters:write') && (
                  <>
                    <button
                      type="button"
                      onClick={() => openEdit(l)}
                      className="p-2 rounded text-[#5C6770] hover:text-[#182026] hover:bg-[#F1EFE9] cursor-pointer"
                      aria-label={`Edit ${l.letterNumber}`}
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(l)}
                      className="p-2 rounded text-[#5C6770] hover:text-[#B91C1C] hover:bg-[#FEF2F2] cursor-pointer"
                      aria-label={`Hapus ${l.letterNumber}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? `Edit Surat ${editing.letterNumber}` : 'Administrasi Surat Baru'}
      >
        <form onSubmit={handleSave} className="space-y-4">
          {!editing && (
            <div className="bg-[#F7F6F2] border border-[#E4E2DC] rounded-md p-3 flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-[#5C6770]">Template Cepat:</span>
              <Button type="button" variant="outline" size="sm" onClick={() => applyTemplate('undangan')}>
                Undangan Rapat
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={() => applyTemplate('izin')}>
                Permohonan Izin
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={() => applyTemplate('tugas')}>
                Surat Tugas
              </Button>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Jenis Surat" required>
              <Select
                value={form.direction}
                onChange={(e) => setForm({ ...form, direction: e.target.value as 'masuk' | 'keluar' })}
              >
                <option value="keluar">Surat Keluar</option>
                <option value="masuk">Surat Masuk</option>
              </Select>
            </FormField>
            <FormField label="Status" required>
              <Select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as LetterRow['status'] })}
              >
                <option value="draf">Draf</option>
                <option value="terkirim">Terkirim</option>
                <option value="diterima">Diterima</option>
                <option value="arsip">Arsip</option>
              </Select>
            </FormField>
            <FormField label="Nomor Surat" required>
              <Input
                required
                value={form.letterNumber}
                onChange={(e) => setForm({ ...form, letterNumber: e.target.value })}
                className="font-mono"
              />
            </FormField>
            <FormField label="Tanggal Surat" required>
              <Input
                type="date"
                required
                value={form.letterDate}
                onChange={(e) => setForm({ ...form, letterDate: e.target.value })}
              />
            </FormField>
            <FormField label="Pengirim" required>
              <Input
                required
                value={form.sender}
                onChange={(e) => setForm({ ...form, sender: e.target.value })}
              />
            </FormField>
            <FormField label="Penerima" required>
              <Input
                required
                value={form.recipient}
                onChange={(e) => setForm({ ...form, recipient: e.target.value })}
              />
            </FormField>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Kategori Surat" required>
              <Select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
              >
                <option value="Undangan">Undangan</option>
                <option value="Permohonan">Permohonan</option>
                <option value="Pemberitahuan">Pemberitahuan</option>
                <option value="Keputusan">Keputusan</option>
                <option value="Keterangan">Keterangan</option>
              </Select>
            </FormField>
            <FormField label="Perihal" required>
              <Input
                required
                value={form.subject}
                onChange={(e) => setForm({ ...form, subject: e.target.value })}
              />
            </FormField>
          </div>

          <FormField label="Isi / Ringkasan Surat">
            <Textarea
              rows={5}
              value={form.bodyContent}
              onChange={(e) => setForm({ ...form, bodyContent: e.target.value })}
            />
          </FormField>

          <FormField label="Lampiran Dokumen (PDF / Foto Scan)">
            <FileUploader
              label="Unggah Scan Surat"
              currentUrl={form.attachmentUrl}
              onUploaded={(url) => setForm({ ...form, attachmentUrl: url })}
            />
          </FormField>

          <div className="flex justify-end gap-2 pt-3 border-t border-[#E4E2DC]">
            <Button type="button" variant="outline" onClick={() => setFormOpen(false)}>
              Batal
            </Button>
            <Button type="submit" loading={saving}>
              Simpan Surat
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Hapus Arsip Surat"
        message={`Hapus surat "${deleteTarget?.letterNumber} — ${deleteTarget?.subject}"?`}
      />
    </div>
  );
}
