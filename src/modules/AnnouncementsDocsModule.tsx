import React, { useCallback, useEffect, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  ExternalLink,
  FileText,
  Film,
  Pencil,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  GoogleWorkspaceButton,
  MediaLightboxModal,
  MediaThumbnailCard,
  type MediaItemData,
} from '../components/MediaPlayer';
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
import {
  deleteDriveFile,
  ensureAgendaDriveFolder,
  uploadMediaToDrive,
} from '../lib/google-drive';
import { getJakartaToday } from '../shared/datetime';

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
interface PhotoItem extends MediaItemData {
  albumId: number;
}

interface AlbumRow {
  id: number;
  title: string;
  description: string;
  category: string;
  activityId?: number | null;
  eventDate: string;
  visibility: 'publik_anggota' | 'pengurus';
  coverUrl: string | null;
  driveFolderId?: string | null;
  driveFolderUrl?: string | null;
  photos: PhotoItem[];
}

export function DocumentationModule() {
  const { can, workspaceConnected, connectGoogleWorkspace, markWorkspaceDisconnected } = useAuth();
  const { showToast } = useToast();

  const [albums, setAlbums] = useState<AlbumRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedAlbum, setSelectedAlbum] = useState<AlbumRow | null>(null);
  const [previewMedia, setPreviewMedia] = useState<PhotoItem | null>(null);
  const [deleteMediaTarget, setDeleteMediaTarget] = useState<PhotoItem | null>(null);
  const [albumFormOpen, setAlbumFormOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [connectingDrive, setConnectingDrive] = useState(false);

  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [uploadStatusText, setUploadStatusText] = useState<string>('');
  const [mediaCaption, setMediaCaption] = useState('');

  const [albumForm, setAlbumForm] = useState({
    title: '',
    description: '',
    category: 'Sosial',
    eventDate: getJakartaToday(),
    visibility: 'publik_anggota' as 'publik_anggota' | 'pengurus',
    coverUrl: '',
  });

  const loadAlbums = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch('/api/documentation');
      const json = (await res.json()) as { albums: AlbumRow[]; error?: string };
      if (!res.ok) throw new Error(json.error || 'Gagal memuat album dokumentasi.');
      setAlbums(json.albums);
      setSelectedAlbum((prev) => (prev ? json.albums.find((a) => a.id === prev.id) || null : null));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat dokumentasi.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAlbums();
  }, [loadAlbums]);

  async function handleConnectDrive() {
    setConnectingDrive(true);
    try {
      await connectGoogleWorkspace();
      showToast('Google Drive terhubung. Media akan diunggah otomatis ke folder agenda.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghubungkan Google Drive', 'error');
    } finally {
      setConnectingDrive(false);
    }
  }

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

  async function handleMediaFilesSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!selectedAlbum || files.length === 0) return;

    setSaving(true);
    try {
      let folderId = selectedAlbum.driveFolderId || null;

      if (workspaceConnected) {
        setUploadStatusText('Menyiapkan folder agenda di Google Drive...');
        setUploadProgress(5);
        const folder = await ensureAgendaDriveFolder(selectedAlbum.title, folderId);
        if (folder.folderId !== folderId) {
          folderId = folder.folderId;
          await authFetch(`/api/documentation/albums/${selectedAlbum.id}`, {
            method: 'PATCH',
            body: JSON.stringify({
              driveFolderId: folder.folderId,
              driveFolderUrl: folder.folderUrl,
            }),
          });
        }
      }

      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const caption =
          files.length === 1 && mediaCaption.trim()
            ? mediaCaption.trim()
            : file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');

        if (workspaceConnected && folderId) {
          setUploadStatusText(`Mengunggah ke Google Drive (${i + 1}/${files.length}): ${file.name}`);
          const uploaded = await uploadMediaToDrive({
            file,
            folderId,
            onProgress: (pct) => setUploadProgress(pct),
          });
          const saveRes = await authFetch(`/api/documentation/albums/${selectedAlbum.id}/photos`, {
            method: 'POST',
            body: JSON.stringify({
              imageUrl: uploaded.imageUrl,
              caption,
              mediaType: uploaded.mediaType,
              driveFileId: uploaded.driveFileId,
              mimeType: uploaded.mimeType,
              thumbnailUrl: uploaded.thumbnailUrl,
            }),
          });
          if (!saveRes.ok) throw new Error('Gagal menyimpan metadata media Drive.');
        } else {
          if (file.size > 50 * 1024 * 1024) {
            throw new Error(`Ukuran ${file.name} melebihi batas unggahan lokal 50 MB. Hubungkan Google Drive untuk file besar.`);
          }
          setUploadStatusText(`Mengunggah media (${i + 1}/${files.length}): ${file.name}`);
          setUploadProgress(40);
          const fd = new FormData();
          fd.append('file', file);
          const upRes = await authFetch('/api/upload', { method: 'POST', body: fd });
          const upJson = (await upRes.json()) as { url?: string; error?: string };
          if (!upRes.ok || !upJson.url) throw new Error(upJson.error || 'Gagal mengunggah media.');

          setUploadProgress(85);
          const isVid = file.type.startsWith('video/');
          const saveRes = await authFetch(`/api/documentation/albums/${selectedAlbum.id}/photos`, {
            method: 'POST',
            body: JSON.stringify({
              imageUrl: upJson.url,
              caption,
              mediaType: isVid ? 'video' : 'image',
              mimeType: file.type || null,
            }),
          });
          if (!saveRes.ok) throw new Error('Gagal menyimpan media ke album.');
        }
      }

      setMediaCaption('');
      showToast(
        workspaceConnected
          ? `${files.length} media diunggah ke Google Drive & siap diputar di website`
          : `${files.length} media berhasil ditambahkan ke album`,
        'success',
      );
      await loadAlbums();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal mengunggah media';
      if (msg === 'GOOGLE_TOKEN_EXPIRED' || msg === 'GOOGLE_NOT_CONNECTED') {
        markWorkspaceDisconnected();
        showToast('Sesi Google Drive berakhir. Klik Hubungkan Google Drive untuk melanjutkan.', 'error');
      } else {
        showToast(msg, 'error');
      }
    } finally {
      setSaving(false);
      setUploadProgress(null);
      setUploadStatusText('');
    }
  }

  async function handleDeleteMedia() {
    if (!deleteMediaTarget) return;
    try {
      if (deleteMediaTarget.driveFileId && workspaceConnected) {
        await deleteDriveFile(deleteMediaTarget.driveFileId);
      }
      const res = await authFetch(`/api/documentation/photos/${deleteMediaTarget.id}`, {
        method: 'DELETE',
      });
      if (!res.ok) throw new Error('Gagal menghapus media.');
      showToast('Media dokumentasi dihapus', 'success');
      setDeleteMediaTarget(null);
      await loadAlbums();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus media', 'error');
    }
  }

  return (
    <div className="space-y-5">
      <div className="bg-white border border-[#E4E2DC] rounded-lg p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-bold text-[#182026]">
            Galeri & Arsip Dokumentasi Kegiatan
          </h2>
          <p className="text-xs text-[#5C6770]">
            Klik album agenda untuk melihat foto & memutar video dokumentasi langsung di website.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {can('docs:write') &&
            (workspaceConnected ? (
              <span className="inline-flex items-center gap-1.5 h-9 px-3 rounded-md bg-[#F0FDF4] border border-[#BBF7D0] text-xs font-semibold text-[#15803D]">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Google Drive Terhubung
              </span>
            ) : (
              <GoogleWorkspaceButton
                label="Hubungkan Google Drive"
                loading={connectingDrive}
                onClick={handleConnectDrive}
              />
            ))}
          {can('docs:write') && (
            <Button type="button" size="sm" onClick={() => setAlbumFormOpen(true)}>
              <Plus className="w-3.5 h-3.5" />
              Buat Album
            </Button>
          )}
        </div>
      </div>

      {loading ? (
        <LoadingState rows={4} />
      ) : error ? (
        <ErrorState message={error} onRetry={loadAlbums} />
      ) : albums.length === 0 ? (
        <EmptyState
          title="Belum ada album dokumentasi"
          description="Album dokumentasi otomatis terbentuk saat Anda membuat agenda baru, atau buat album manual di sini."
          actionLabel={can('docs:write') ? 'Buat Album Baru' : undefined}
          onAction={can('docs:write') ? () => setAlbumFormOpen(true) : undefined}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {albums.map((al) => {
            const videoCount = al.photos.filter((p) => p.mediaType === 'video').length;
            const photoCount = al.photos.length - videoCount;
            const firstThumb =
              al.coverUrl ||
              al.photos.find((p) => p.mediaType !== 'video')?.imageUrl ||
              al.photos[0]?.thumbnailUrl;
            return (
              <div
                key={al.id}
                className="bg-white border border-[#E4E2DC] rounded-lg overflow-hidden flex flex-col hover:border-[#182026] transition-colors"
              >
                <button
                  type="button"
                  onClick={() => setSelectedAlbum(al)}
                  className="relative w-full text-left cursor-pointer"
                >
                  <SafeImage
                    src={firstThumb}
                    alt={al.title}
                    className="w-full h-44 object-cover border-b border-[#E4E2DC]"
                    fallbackText={al.category}
                  />
                  {al.driveFolderId && (
                    <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded bg-white/95 border border-[#E4E2DC] text-[10px] font-semibold text-[#1E3A34]">
                      Google Drive
                    </span>
                  )}
                </button>
                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                  <div>
                    <div className="flex items-center justify-between gap-2 text-xs text-[#5C6770]">
                      <span>
                        {al.category} · <span className="font-mono">{formatDateId(al.eventDate)}</span>
                      </span>
                      <span className="font-mono">
                        {photoCount} foto{videoCount > 0 ? ` · ${videoCount} video` : ''}
                      </span>
                    </div>
                    <h3 className="font-display text-base font-bold text-[#182026] mt-1.5">{al.title}</h3>
                    <p className="text-xs text-[#5C6770] mt-1 line-clamp-2">{al.description}</p>
                  </div>
                  <Button type="button" variant="outline" size="sm" onClick={() => setSelectedAlbum(al)}>
                    <Camera className="w-3.5 h-3.5" />
                    Buka Album & Putar Media
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Album Viewer & Multi Photo/Video Drive Upload Modal */}
      <Modal
        open={Boolean(selectedAlbum)}
        onClose={() => setSelectedAlbum(null)}
        title={selectedAlbum?.title || ''}
        subtitle={selectedAlbum ? `${selectedAlbum.category} · ${formatDateId(selectedAlbum.eventDate)}` : ''}
        maxWidth="max-w-4xl"
      >
        {selectedAlbum && (
          <div className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-sm text-[#5C6770]">{selectedAlbum.description}</p>
              {selectedAlbum.driveFolderUrl && (
                <a
                  href={selectedAlbum.driveFolderUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 h-8 rounded-md border border-[#E4E2DC] bg-[#FAF9F6] hover:bg-[#F1EFE9] text-xs font-medium text-[#182026] shrink-0"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Folder Drive
                </a>
              )}
            </div>

            {can('docs:write') && (
              <div className="bg-[#F7F6F2] border border-[#E4E2DC] rounded-lg p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-[#182026]">
                      Unggah Foto atau Video Dokumentasi
                    </p>
                    <p className="text-[11px] text-[#5C6770]">
                      {workspaceConnected
                        ? `Terhubung ke Google Drive — otomatis masuk ke folder "${selectedAlbum.title}"`
                        : 'Hubungkan Google Drive agar foto & video tersimpan langsung di Drive organisasi.'}
                    </p>
                  </div>
                  {!workspaceConnected && (
                    <GoogleWorkspaceButton
                      label="Hubungkan Drive"
                      loading={connectingDrive}
                      onClick={handleConnectDrive}
                    />
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
                  <div className="sm:col-span-7">
                    <Input
                      value={mediaCaption}
                      onChange={(e) => setMediaCaption(e.target.value)}
                      placeholder="Keterangan singkat foto/video (opsional)..."
                      disabled={saving}
                    />
                  </div>
                  <div className="sm:col-span-5">
                    <label className="w-full inline-flex items-center justify-center gap-2 h-10 px-4 text-xs font-semibold bg-[#A91D22] text-white hover:bg-[#8E171B] rounded-md cursor-pointer transition-colors">
                      {saving ? (
                        <span className="inline-flex items-center gap-1" aria-hidden="true">
                          <span className="w-1.5 h-1.5 rounded-full bg-current animate-pulse" />
                          <span className="w-1.5 h-1.5 rounded-full bg-current animate-pulse [animation-delay:150ms]" />
                          <span className="w-1.5 h-1.5 rounded-full bg-current animate-pulse [animation-delay:300ms]" />
                        </span>
                      ) : (
                        <Upload className="w-4 h-4" />
                      )}
                      <span>{saving ? 'Mengunggah...' : 'Pilih Foto / Video'}</span>
                      <input
                        type="file"
                        multiple
                        accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime"
                        onChange={handleMediaFilesSelected}
                        className="sr-only"
                        disabled={saving}
                      />
                    </label>
                  </div>
                </div>

                {uploadProgress !== null && (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-[#5C6770]">
                      <span className="truncate">{uploadStatusText}</span>
                      <span className="font-mono font-semibold text-[#182026]">{uploadProgress}%</span>
                    </div>
                    <div className="w-full h-2 bg-[#E4E2DC] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#1E3A34] transition-all duration-150"
                        style={{ width: `${uploadProgress}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {selectedAlbum.photos.length === 0 ? (
              <div className="border border-dashed border-[#E4E2DC] rounded-lg py-10 text-center space-y-1.5">
                <Film className="w-7 h-7 text-[#8A949E] mx-auto" />
                <p className="text-sm font-semibold text-[#182026]">Belum ada foto atau video di album ini</p>
                <p className="text-xs text-[#5C6770]">
                  Pengurus dapat mengunggah foto dan video kegiatan langsung di atas untuk diputar di halaman ini.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {selectedAlbum.photos.map((p) => (
                  <MediaThumbnailCard
                    key={p.id}
                    item={p}
                    onOpen={(media) => setPreviewMedia(media as PhotoItem)}
                    canDelete={can('docs:write')}
                    onDelete={(media) => setDeleteMediaTarget(media as PhotoItem)}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* In-App Real-Time Photo & Video Player */}
      <MediaLightboxModal item={previewMedia} onClose={() => setPreviewMedia(null)} />

      {/* Confirm Delete Media */}
      <ConfirmDialog
        open={Boolean(deleteMediaTarget)}
        onClose={() => setDeleteMediaTarget(null)}
        onConfirm={handleDeleteMedia}
        title="Hapus Media Dokumentasi"
        message={`Hapus "${deleteMediaTarget?.caption}" dari album dokumentasi${
          deleteMediaTarget?.driveFileId ? ' dan Google Drive' : ''
        }?`}
      />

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
