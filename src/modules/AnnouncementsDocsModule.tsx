import React, { useCallback, useEffect, useState } from 'react';
import {
  Camera,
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
  SafeImage,
  Select,
  StatusText,
  Textarea,
  useToast,
} from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { formatDateId } from '../lib/export';
import { authFetch } from '../lib/firebase';

// ==================== ANNOUNCEMENTS MODULE ====================
interface AnnouncementRow {
  id: number;
  title: string;
  content: string;
  category: string;
  imageUrl: string | null;
  attachmentUrl: string | null;
  targetAudience: 'semua' | 'pengurus' | 'divisi';
  targetDivisionId: number | null;
  isPriority: boolean;
  status: 'draf' | 'dipublikasikan' | 'arsip';
  publishedAt: string;
}

export function AnnouncementsModule() {
  const { can } = useAuth();
  const { showToast } = useToast();

  const [items, setItems] = useState<AnnouncementRow[]>([]);
  const [divisions, setDivisions] = useState<Array<{ id: number; name: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<AnnouncementRow | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<AnnouncementRow | null>(null);

  const [form, setForm] = useState({
    title: '',
    content: '',
    category: 'Umum',
    imageUrl: '',
    attachmentUrl: '',
    targetAudience: 'semua' as AnnouncementRow['targetAudience'],
    targetDivisionId: '',
    isPriority: false,
    status: 'dipublikasikan' as AnnouncementRow['status'],
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [annRes, divRes] = await Promise.all([
        authFetch('/api/announcements'),
        authFetch('/api/divisions'),
      ]);
      const annJson = (await annRes.json()) as { announcements: AnnouncementRow[]; error?: string };
      if (!annRes.ok) throw new Error(annJson.error || 'Gagal memuat pengumuman.');
      setItems(annJson.announcements);
      if (divRes.ok) {
        const dJson = (await divRes.json()) as { divisions: Array<{ id: number; name: string }> };
        setDivisions(dJson.divisions);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat pengumuman.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  function openCreate() {
    setEditing(null);
    setForm({
      title: '',
      content: '',
      category: 'Umum',
      imageUrl: '',
      attachmentUrl: '',
      targetAudience: 'semua',
      targetDivisionId: '',
      isPriority: false,
      status: 'dipublikasikan',
    });
    setFormOpen(true);
  }

  function openEdit(a: AnnouncementRow) {
    setEditing(a);
    setForm({
      title: a.title,
      content: a.content,
      category: a.category,
      imageUrl: a.imageUrl || '',
      attachmentUrl: a.attachmentUrl || '',
      targetAudience: a.targetAudience,
      targetDivisionId: a.targetDivisionId ? String(a.targetDivisionId) : '',
      isPriority: a.isPriority,
      status: a.status,
    });
    setFormOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        ...form,
        imageUrl: form.imageUrl.trim() || null,
        attachmentUrl: form.attachmentUrl.trim() || null,
        targetDivisionId: form.targetDivisionId ? Number(form.targetDivisionId) : null,
      };
      const res = await authFetch(editing ? `/api/announcements/${editing.id}` : '/api/announcements', {
        method: editing ? 'PATCH' : 'POST',
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Gagal menyimpan pengumuman.');
      showToast('Pengumuman disimpan', 'success');
      setFormOpen(false);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan pengumuman', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    try {
      const res = await authFetch(`/api/announcements/${deleteTarget.id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Gagal menghapus.');
      showToast('Pengumuman dihapus', 'success');
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus', 'error');
    }
  }

  return (
    <div className="space-y-5">
      <div className="bg-white border border-[#E4E2DC] rounded-lg p-4 flex items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-bold text-[#182026]">
            Papan Pengumuman & Informasi Resmi
          </h2>
          <p className="text-xs text-[#5C6770]">
            Pengumuman organisasi dan edaran bidang sesuai hak akses penerima.
          </p>
        </div>
        {can('announcements:write') && (
          <Button type="button" size="sm" onClick={openCreate}>
            <Plus className="w-3.5 h-3.5" />
            Buat Pengumuman
          </Button>
        )}
      </div>

      {loading ? (
        <LoadingState rows={4} />
      ) : error ? (
        <ErrorState message={error} onRetry={loadData} />
      ) : items.length === 0 ? (
        <EmptyState
          title="Belum ada pengumuman aktif"
          description="Terbitkan pengumuman resmi untuk seluruh anggota atau khusus pengurus."
        />
      ) : (
        <div className="space-y-4">
          {items.map((a) => (
            <article key={a.id} className="bg-white border border-[#E4E2DC] rounded-lg overflow-hidden">
              <div className="grid grid-cols-1 md:grid-cols-12">
                {a.imageUrl && (
                  <div className="md:col-span-4 border-b md:border-b-0 md:border-r border-[#E4E2DC]">
                    <SafeImage
                      src={a.imageUrl}
                      alt={a.title}
                      className="w-full h-48 md:h-full object-cover"
                      fallbackText={a.category}
                    />
                  </div>
                )}
                <div className={`${a.imageUrl ? 'md:col-span-8' : 'md:col-span-12'} p-5 flex flex-col justify-between gap-4`}>
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs text-[#5C6770]">
                        <span className="font-semibold text-[#182026]">{a.category}</span>
                        <span>·</span>
                        <span className="font-mono tabular-nums">{formatDateId(a.publishedAt)}</span>
                        <span>·</span>
                        <span>Target: {a.targetAudience}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        {a.isPriority && <StatusText tone="danger">Prioritas</StatusText>}
                        {a.status !== 'dipublikasikan' && <StatusText tone="neutral">{a.status}</StatusText>}
                      </div>
                    </div>
                    <h3 className="font-display text-lg font-bold text-[#182026] mt-2">{a.title}</h3>
                    <p className="text-sm text-[#5C6770] mt-2 leading-relaxed whitespace-pre-line">
                      {a.content}
                    </p>
                  </div>

                  <div className="flex items-center justify-between pt-3 border-t border-[#E4E2DC]">
                    <div>
                      {a.attachmentUrl && (
                        <a
                          href={a.attachmentUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#A91D22] hover:underline"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          Unduh Lampiran
                        </a>
                      )}
                    </div>
                    {can('announcements:write') && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(a)}
                          className="p-2 rounded text-[#5C6770] hover:text-[#182026] hover:bg-[#F1EFE9] cursor-pointer"
                          aria-label={`Edit ${a.title}`}
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(a)}
                          className="p-2 rounded text-[#5C6770] hover:text-[#B91C1C] hover:bg-[#FEF2F2] cursor-pointer"
                          aria-label={`Hapus ${a.title}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Edit Pengumuman' : 'Buat Pengumuman Baru'}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <FormField label="Judul Pengumuman" required>
            <Input
              required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
            />
          </FormField>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <FormField label="Kategori" required>
              <Select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
              >
                <option value="Umum">Umum</option>
                <option value="Kegiatan">Kegiatan</option>
                <option value="Keuangan">Keuangan</option>
                <option value="Rapat">Rapat</option>
                <option value="Mendesak">Mendesak</option>
              </Select>
            </FormField>
            <FormField label="Target Penerima" required>
              <Select
                value={form.targetAudience}
                onChange={(e) =>
                  setForm({ ...form, targetAudience: e.target.value as AnnouncementRow['targetAudience'] })
                }
              >
                <option value="semua">Seluruh Anggota</option>
                <option value="pengurus">Khusus Pengurus</option>
                <option value="divisi">Bidang Tertentu</option>
              </Select>
            </FormField>
            <FormField label="Status Publikasi" required>
              <Select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as AnnouncementRow['status'] })}
              >
                <option value="dipublikasikan">Publikasikan</option>
                <option value="draf">Draf</option>
                <option value="arsip">Arsip</option>
              </Select>
            </FormField>
          </div>

          {form.targetAudience === 'divisi' && (
            <FormField label="Pilih Bidang Sasaran">
              <Select
                value={form.targetDivisionId}
                onChange={(e) => setForm({ ...form, targetDivisionId: e.target.value })}
              >
                <option value="">Pilih bidang...</option>
                {divisions.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </Select>
            </FormField>
          )}

          <FormField label="Isi Pengumuman" required>
            <Textarea
              required
              rows={4}
              value={form.content}
              onChange={(e) => setForm({ ...form, content: e.target.value })}
            />
          </FormField>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Gambar Pengumuman (Opsional)">
              <FileUploader
                label="Unggah Gambar"
                accept="image/jpeg,image/png,image/webp"
                currentUrl={form.imageUrl}
                onUploaded={(url) => setForm({ ...form, imageUrl: url })}
              />
            </FormField>
            <FormField label="Lampiran Dokumen (Opsional)">
              <FileUploader
                label="Unggah PDF/Dokumen"
                currentUrl={form.attachmentUrl}
                onUploaded={(url) => setForm({ ...form, attachmentUrl: url })}
              />
            </FormField>
          </div>

          <label className="flex items-center gap-2 text-xs text-[#182026] cursor-pointer">
            <input
              type="checkbox"
              checked={form.isPriority}
              onChange={(e) => setForm({ ...form, isPriority: e.target.checked })}
            />
            <span>Tandai sebagai Pengumuman Prioritas</span>
          </label>

          <div className="flex justify-end gap-2 pt-3 border-t border-[#E4E2DC]">
            <Button type="button" variant="outline" onClick={() => setFormOpen(false)}>
              Batal
            </Button>
            <Button type="submit" loading={saving}>
              Simpan Pengumuman
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Hapus Pengumuman"
        message={`Hapus pengumuman "${deleteTarget?.title}"?`}
      />
    </div>
  );
}

// ==================== DOCUMENTATION ALBUMS MODULE ====================
interface PhotoItem {
  id: number;
  albumId: number;
  imageUrl: string;
  caption: string;
}

interface AlbumRow {
  id: number;
  title: string;
  description: string;
  category: string;
  eventDate: string;
  visibility: 'publik_anggota' | 'pengurus';
  coverUrl: string | null;
  photos: PhotoItem[];
}

export function DocumentationModule() {
  const { can } = useAuth();
  const { showToast } = useToast();

  const [albums, setAlbums] = useState<AlbumRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedAlbum, setSelectedAlbum] = useState<AlbumRow | null>(null);
  const [previewPhoto, setPreviewPhoto] = useState<PhotoItem | null>(null);
  const [albumFormOpen, setAlbumFormOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const [albumForm, setAlbumForm] = useState({
    title: '',
    description: '',
    category: 'Sosial',
    eventDate: new Date().toISOString().slice(0, 10),
    visibility: 'publik_anggota' as 'publik_anggota' | 'pengurus',
    coverUrl: '',
  });

  const [photoForm, setPhotoForm] = useState({ imageUrl: '', caption: '' });

  const loadAlbums = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch('/api/documentation');
      const json = (await res.json()) as { albums: AlbumRow[]; error?: string };
      if (!res.ok) throw new Error(json.error || 'Gagal memuat album dokumentasi.');
      setAlbums(json.albums);
      if (selectedAlbum) {
        const updated = json.albums.find((a) => a.id === selectedAlbum.id) || null;
        setSelectedAlbum(updated);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat dokumentasi.');
    } finally {
      setLoading(false);
    }
  }, [selectedAlbum]);

  useEffect(() => {
    void loadAlbums();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleCreateAlbum(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await authFetch('/api/documentation/albums', {
        method: 'POST',
        body: JSON.stringify({
          ...albumForm,
          coverUrl: albumForm.coverUrl.trim() || null,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Gagal membuat album.');
      showToast('Album dokumentasi dibuat', 'success');
      setAlbumFormOpen(false);
      await loadAlbums();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal membuat album', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleAddPhoto(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedAlbum) return;
    setSaving(true);
    try {
      const res = await authFetch(`/api/documentation/albums/${selectedAlbum.id}/photos`, {
        method: 'POST',
        body: JSON.stringify(photoForm),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Gagal menambahkan foto.');
      showToast('Foto ditambahkan ke album', 'success');
      setPhotoForm({ imageUrl: '', caption: '' });
      await loadAlbums();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menambah foto', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="bg-white border border-[#E4E2DC] rounded-lg p-4 flex items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-bold text-[#182026]">
            Galeri & Arsip Dokumentasi Kegiatan
          </h2>
          <p className="text-xs text-[#5C6770]">
            Kumpulan album foto kegiatan Karang Taruna yang terarsip rapi.
          </p>
        </div>
        {can('docs:write') && (
          <Button type="button" size="sm" onClick={() => setAlbumFormOpen(true)}>
            <Plus className="w-3.5 h-3.5" />
            Buat Album
          </Button>
        )}
      </div>

      {loading ? (
        <LoadingState rows={4} />
      ) : error ? (
        <ErrorState message={error} onRetry={loadAlbums} />
      ) : albums.length === 0 ? (
        <EmptyState
          title="Belum ada album dokumentasi"
          description="Buat album baru untuk mengunggah dokumentasi foto kegiatan organisasi."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {albums.map((al) => (
            <div
              key={al.id}
              className="bg-white border border-[#E4E2DC] rounded-lg overflow-hidden flex flex-col"
            >
              <SafeImage
                src={al.coverUrl || al.photos[0]?.imageUrl}
                alt={al.title}
                className="w-full h-44 object-cover border-b border-[#E4E2DC]"
                fallbackText={al.category}
              />
              <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs text-[#5C6770]">
                    <span>
                      {al.category} · <span className="font-mono">{formatDateId(al.eventDate)}</span>
                    </span>
                    <span className="font-mono">{al.photos.length} foto</span>
                  </div>
                  <h3 className="font-display text-base font-bold text-[#182026] mt-1.5">{al.title}</h3>
                  <p className="text-xs text-[#5C6770] mt-1 line-clamp-2">{al.description}</p>
                </div>
                <Button type="button" variant="outline" size="sm" onClick={() => setSelectedAlbum(al)}>
                  <Camera className="w-3.5 h-3.5" />
                  Buka Album
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Album Viewer & Upload Modal */}
      <Modal
        open={Boolean(selectedAlbum)}
        onClose={() => setSelectedAlbum(null)}
        title={selectedAlbum?.title || ''}
        subtitle={selectedAlbum ? `${selectedAlbum.category} · ${formatDateId(selectedAlbum.eventDate)}` : ''}
        maxWidth="max-w-3xl"
      >
        {selectedAlbum && (
          <div className="space-y-5">
            <p className="text-sm text-[#5C6770]">{selectedAlbum.description}</p>

            {can('docs:write') && (
              <form
                onSubmit={handleAddPhoto}
                className="bg-[#F7F6F2] border border-[#E4E2DC] rounded-lg p-4 space-y-3"
              >
                <p className="text-xs font-semibold text-[#182026]">Tambah Foto ke Album</p>
                <FileUploader
                  label="Pilih & Unggah Foto"
                  accept="image/jpeg,image/png,image/webp"
                  currentUrl={photoForm.imageUrl}
                  onUploaded={(url) => setPhotoForm({ ...photoForm, imageUrl: url })}
                />
                <div className="flex flex-col sm:flex-row gap-2">
                  <Input
                    required
                    value={photoForm.caption}
                    onChange={(e) => setPhotoForm({ ...photoForm, caption: e.target.value })}
                    placeholder="Keterangan singkat foto..."
                  />
                  <Button type="submit" disabled={!photoForm.imageUrl} loading={saving}>
                    Simpan Foto
                  </Button>
                </div>
              </form>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {selectedAlbum.photos.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPreviewPhoto(p)}
                  className="text-left border border-[#E4E2DC] rounded-lg overflow-hidden hover:border-[#182026] cursor-pointer"
                >
                  <SafeImage
                    src={p.imageUrl}
                    alt={p.caption}
                    className="w-full h-44 object-cover"
                    fallbackText="Foto"
                  />
                  <p className="p-2.5 text-xs text-[#182026]">{p.caption}</p>
                </button>
              ))}
            </div>
          </div>
        )}
      </Modal>

      {/* Lightbox Image Preview */}
      <Modal
        open={Boolean(previewPhoto)}
        onClose={() => setPreviewPhoto(null)}
        title="Pratinjau Dokumentasi"
        maxWidth="max-w-3xl"
      >
        {previewPhoto && (
          <div className="space-y-3">
            <SafeImage
              src={previewPhoto.imageUrl}
              alt={previewPhoto.caption}
              className="w-full max-h-[65vh] object-contain bg-[#F7F6F2] rounded"
            />
            <p className="text-sm text-[#182026]">{previewPhoto.caption}</p>
          </div>
        )}
      </Modal>

      {/* New Album Modal */}
      <Modal open={albumFormOpen} onClose={() => setAlbumFormOpen(false)} title="Buat Album Dokumentasi">
        <form onSubmit={handleCreateAlbum} className="space-y-4">
          <FormField label="Judul Album" required>
            <Input
              required
              value={albumForm.title}
              onChange={(e) => setAlbumForm({ ...albumForm, title: e.target.value })}
            />
          </FormField>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <FormField label="Kategori" required>
              <Select
                value={albumForm.category}
                onChange={(e) => setAlbumForm({ ...albumForm, category: e.target.value })}
              >
                <option value="Sosial">Sosial</option>
                <option value="Lingkungan">Lingkungan</option>
                <option value="Ekonomi Kreatif">Ekonomi Kreatif</option>
                <option value="Olahraga & Seni">Olahraga & Seni</option>
                <option value="Rapat & Organisasi">Rapat & Organisasi</option>
              </Select>
            </FormField>
            <FormField label="Tanggal Kegiatan" required>
              <Input
                type="date"
                required
                value={albumForm.eventDate}
                onChange={(e) => setAlbumForm({ ...albumForm, eventDate: e.target.value })}
              />
            </FormField>
            <FormField label="Akses Dokumentasi" required>
              <Select
                value={albumForm.visibility}
                onChange={(e) =>
                  setAlbumForm({ ...albumForm, visibility: e.target.value as 'publik_anggota' | 'pengurus' })
                }
              >
                <option value="publik_anggota">Seluruh Anggota</option>
                <option value="pengurus">Khusus Pengurus</option>
              </Select>
            </FormField>
          </div>
          <FormField label="Deskripsi Album" required>
            <Textarea
              required
              rows={3}
              value={albumForm.description}
              onChange={(e) => setAlbumForm({ ...albumForm, description: e.target.value })}
            />
          </FormField>
          <FormField label="Sampul Album (Opsional)">
            <FileUploader
              label="Unggah Foto Sampul"
              accept="image/jpeg,image/png,image/webp"
              currentUrl={albumForm.coverUrl}
              onUploaded={(url) => setAlbumForm({ ...albumForm, coverUrl: url })}
            />
          </FormField>
          <div className="flex justify-end gap-2 pt-3 border-t border-[#E4E2DC]">
            <Button type="button" variant="outline" onClick={() => setAlbumFormOpen(false)}>
              Batal
            </Button>
            <Button type="submit" loading={saving}>
              Simpan Album
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
