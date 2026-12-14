import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  Download,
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
  SearchBar,
  Select,
  StatusText,
  Tabs,
  Textarea,
  useToast,
} from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { exportTableToPDF, formatDateId, formatRupiah } from '../lib/export';
import { authFetch } from '../lib/firebase';
import { getJakartaToday } from '../shared/datetime';

interface InventoryItem {
  id: number;
  itemCode: string;
  name: string;
  category: string;
  quantity: number;
  availableQuantity: number;
  condition: 'baik' | 'perlu_perawatan' | 'rusak' | 'tidak_tersedia';
  storageLocation: string;
  purchaseDate: string;
  purchasePrice: number;
  picMemberId: number | null;
  picName: string | null;
  photoUrl: string | null;
  notes: string | null;
}

interface LoanRow {
  id: number;
  itemId: number;
  itemCode: string;
  itemName: string;
  borrowerName: string;
  quantity: number;
  loanDate: string;
  dueDate: string;
  returnDate: string | null;
  purpose: string;
  status: 'menunggu' | 'dipinjam' | 'dikembalikan' | 'ditolak';
}

const COND_META: Record<string, { label: string; tone: 'success' | 'warning' | 'danger' | 'neutral' }> = {
  baik: { label: 'Baik', tone: 'success' },
  perlu_perawatan: { label: 'Perlu Perawatan', tone: 'warning' },
  rusak: { label: 'Rusak', tone: 'danger' },
  tidak_tersedia: { label: 'Tidak Tersedia', tone: 'neutral' },
};

const EMPTY_ITEM = {
  itemCode: '',
  name: '',
  category: 'Perlengkapan Acara',
  quantity: '1',
  condition: 'baik' as InventoryItem['condition'],
  storageLocation: 'Sekretariat RT 11 / RW 12 Taman Edelweiss',
  purchaseDate: getJakartaToday(),
  purchasePrice: '500000',
  picMemberId: '',
  photoUrl: '',
  notes: '',
};

export function InventoryModule() {
  const { can, user, orgConfig } = useAuth();
  const { showToast } = useToast();

  const [tab, setTab] = useState<'items' | 'loans'>('items');
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [loans, setLoans] = useState<LoanRow[]>([]);
  const [members, setMembers] = useState<Array<{ id: number; fullName: string }>>([]);

  const [search, setSearch] = useState('');
  const [condFilter, setCondFilter] = useState('semua');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [itemFormOpen, setItemFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<InventoryItem | null>(null);
  const [itemForm, setItemForm] = useState(EMPTY_ITEM);
  const [saving, setSaving] = useState(false);

  const [loanFormOpen, setLoanFormOpen] = useState(false);
  const [loanForm, setLoanForm] = useState({
    itemId: '',
    borrowerName: user?.displayName || '',
    quantity: '1',
    loanDate: getJakartaToday(),
    dueDate: getJakartaToday(new Date(Date.now() + 3 * 86400000)),
    purpose: '',
  });

  const [deleteTarget, setDeleteTarget] = useState<InventoryItem | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (condFilter !== 'semua') params.set('condition', condFilter);

      const [itemRes, loanRes, memRes] = await Promise.all([
        authFetch(`/api/inventory/items?${params.toString()}`),
        authFetch('/api/inventory/loans'),
        authFetch('/api/members?limit=100'),
      ]);

      const itemJson = (await itemRes.json()) as { items: InventoryItem[]; error?: string };
      const loanJson = (await loanRes.json()) as { loans: LoanRow[]; error?: string };
      if (!itemRes.ok) throw new Error(itemJson.error || 'Gagal memuat inventaris.');
      if (!loanRes.ok) throw new Error(loanJson.error || 'Gagal memuat peminjaman.');

      setItems(itemJson.items);
      setLoans(loanJson.loans);

      if (memRes.ok) {
        const mJson = (await memRes.json()) as { members: Array<{ id: number; fullName: string }> };
        setMembers(mJson.members);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat inventaris.');
    } finally {
      setLoading(false);
    }
  }, [search, condFilter]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  function openCreateItem() {
    setEditingItem(null);
    setItemForm({
      ...EMPTY_ITEM,
      purchaseDate: getJakartaToday(),
      itemCode: `INV-KR-${String(items.length + 1).padStart(3, '0')}`,
    });
    setItemFormOpen(true);
  }

  function openEditItem(item: InventoryItem) {
    setEditingItem(item);
    setItemForm({
      itemCode: item.itemCode,
      name: item.name,
      category: item.category,
      quantity: String(item.quantity),
      condition: item.condition,
      storageLocation: item.storageLocation,
      purchaseDate: item.purchaseDate,
      purchasePrice: String(item.purchasePrice),
      picMemberId: item.picMemberId ? String(item.picMemberId) : '',
      photoUrl: item.photoUrl || '',
      notes: item.notes || '',
    });
    setItemFormOpen(true);
  }

  async function handleSaveItem(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        itemCode: itemForm.itemCode.trim(),
        name: itemForm.name.trim(),
        category: itemForm.category,
        quantity: Number(itemForm.quantity),
        condition: itemForm.condition,
        storageLocation: itemForm.storageLocation.trim(),
        purchaseDate: itemForm.purchaseDate,
        purchasePrice: Number(itemForm.purchasePrice) || 0,
        picMemberId: itemForm.picMemberId ? Number(itemForm.picMemberId) : null,
        photoUrl: itemForm.photoUrl.trim() || null,
        notes: itemForm.notes.trim() || null,
      };
      const res = await authFetch(
        editingItem ? `/api/inventory/items/${editingItem.id}` : '/api/inventory/items',
        { method: editingItem ? 'PATCH' : 'POST', body: JSON.stringify(payload) },
      );
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Gagal menyimpan barang.');
      showToast('Data inventaris disimpan', 'success');
      setItemFormOpen(false);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan barang', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteItem() {
    if (!deleteTarget) return;
    try {
      const res = await authFetch(`/api/inventory/items/${deleteTarget.id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Gagal menghapus barang.');
      showToast('Barang dihapus dari daftar', 'success');
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus', 'error');
    }
  }

  async function handleCreateLoan(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await authFetch('/api/inventory/loans', {
        method: 'POST',
        body: JSON.stringify({
          itemId: Number(loanForm.itemId),
          borrowerName: loanForm.borrowerName.trim(),
          quantity: Number(loanForm.quantity),
          loanDate: loanForm.loanDate,
          dueDate: loanForm.dueDate,
          purpose: loanForm.purpose.trim(),
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Gagal mengajukan peminjaman.');
      showToast('Permohonan peminjaman dikirim', 'success');
      setLoanFormOpen(false);
      setTab('loans');
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengajukan pinjam', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleLoanStatus(loanId: number, status: 'dipinjam' | 'dikembalikan' | 'ditolak') {
    try {
      const res = await authFetch(`/api/inventory/loans/${loanId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Gagal memperbarui status.');
      showToast('Status peminjaman diperbarui', 'success');
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memperbarui peminjaman', 'error');
    }
  }

  function handleExportPDF() {
    exportTableToPDF({
      orgName: orgConfig.orgName,
      title: 'Laporan Inventaris Barang Organisasi',
      subtitle: `${items.length} jenis aset terdaftar`,
      columns: ['Kode', 'Nama Barang', 'Kategori', 'Stok', 'Tersedia', 'Kondisi', 'Lokasi'],
      rows: items.map((i) => [
        i.itemCode,
        i.name,
        i.category,
        i.quantity,
        i.availableQuantity,
        COND_META[i.condition]?.label || i.condition,
        i.storageLocation,
      ]),
      filename: 'laporan-inventaris-kumpulan-remaja',
    });
  }

  return (
    <div className="space-y-5">
      <div className="bg-white border border-[#E4E2DC] rounded-lg p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <Tabs
            items={[
              { id: 'items', label: 'Daftar Barang', count: items.length },
              { id: 'loans', label: 'Peminjaman', count: loans.length },
            ]}
            active={tab}
            onChange={setTab}
          />
          {tab === 'items' && (
            <>
              <SearchBar
                value={search}
                onChange={setSearch}
                placeholder="Cari barang atau kode..."
                className="w-full sm:w-56"
              />
              <Select
                value={condFilter}
                onChange={(e) => setCondFilter(e.target.value)}
                className="w-full sm:w-44"
              >
                <option value="semua">Semua Kondisi</option>
                <option value="baik">Baik</option>
                <option value="perlu_perawatan">Perlu Perawatan</option>
                <option value="rusak">Rusak</option>
                <option value="tidak_tersedia">Tidak Tersedia</option>
              </Select>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button type="button" variant="outline" size="sm" onClick={handleExportPDF}>
            <Download className="w-3.5 h-3.5" />
            PDF
          </Button>
          {can('inventory:loan_request') && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                setLoanForm({
                  itemId: items.find((i) => i.availableQuantity > 0)?.id.toString() || '',
                  borrowerName: user?.displayName || '',
                  quantity: '1',
                  loanDate: getJakartaToday(),
                  dueDate: getJakartaToday(new Date(Date.now() + 3 * 86400000)),
                  purpose: '',
                });
                setLoanFormOpen(true);
              }}
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              Ajukan Pinjam
            </Button>
          )}
          {can('inventory:write') && (
            <Button type="button" size="sm" onClick={openCreateItem}>
              <Plus className="w-3.5 h-3.5" />
              Tambah Barang
            </Button>
          )}
        </div>
      </div>

      {loading ? (
        <LoadingState rows={5} />
      ) : error ? (
        <ErrorState message={error} onRetry={loadData} />
      ) : tab === 'items' ? (
        items.length === 0 ? (
          <EmptyState
            title="Belum ada barang inventaris"
            description="Tambahkan peralatan dan aset organisasi untuk memantau ketersediaan dan kondisi."
          />
        ) : (
          <div className="bg-white border border-[#E4E2DC] rounded-lg overflow-hidden">
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E4E2DC] bg-[#FAF9F6] text-[11px] font-semibold text-[#5C6770]">
                    <th className="py-3 px-4">Barang</th>
                    <th className="py-3 px-4">Kategori & Lokasi</th>
                    <th className="py-3 px-4 text-right">Tersedia / Total</th>
                    <th className="py-3 px-4">Kondisi</th>
                    <th className="py-3 px-4 text-right">Nilai Beli</th>
                    <th className="py-3 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4E2DC] text-sm">
                  {items.map((item) => {
                    const meta = COND_META[item.condition] || { label: item.condition, tone: 'neutral' };
                    return (
                      <tr key={item.id} className="hover:bg-[#FAF9F6]">
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-3">
                            <SafeImage
                              src={item.photoUrl}
                              alt={item.name}
                              className="w-10 h-10 rounded object-cover border border-[#E4E2DC] shrink-0"
                              fallbackText={item.name}
                            />
                            <div>
                              <p className="font-semibold text-[#182026]">{item.name}</p>
                              <p className="font-mono text-xs text-[#5C6770]">
                                {item.itemCode} · PJ: {item.picName || '-'}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs">
                          <p className="font-medium text-[#182026]">{item.category}</p>
                          <p className="text-[#5C6770]">{item.storageLocation}</p>
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold">
                          <span className={item.availableQuantity > 0 ? 'text-[#15803D]' : 'text-[#B91C1C]'}>
                            {item.availableQuantity}
                          </span>
                          <span className="text-[#5C6770]"> / {item.quantity}</span>
                        </td>
                        <td className="py-3 px-4">
                          <StatusText tone={meta.tone}>{meta.label}</StatusText>
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-[#5C6770]">
                          {formatRupiah(item.purchasePrice)}
                        </td>
                        <td className="py-3 px-4 text-right">
                          {can('inventory:write') && (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openEditItem(item)}
                                className="p-2 rounded text-[#5C6770] hover:text-[#182026] hover:bg-[#F1EFE9] cursor-pointer"
                                aria-label={`Edit ${item.name}`}
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(item)}
                                className="p-2 rounded text-[#5C6770] hover:text-[#B91C1C] hover:bg-[#FEF2F2] cursor-pointer"
                                aria-label={`Hapus ${item.name}`}
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="md:hidden divide-y divide-[#E4E2DC]">
              {items.map((item) => {
                const meta = COND_META[item.condition] || { label: item.condition, tone: 'neutral' };
                return (
                  <div key={item.id} className="p-4 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#182026]">{item.name}</p>
                      <p className="text-xs text-[#5C6770]">
                        <span className="font-mono">{item.itemCode}</span> · {item.storageLocation}
                      </p>
                      <div className="flex items-center gap-2 mt-1.5">
                        <StatusText tone={meta.tone}>{meta.label}</StatusText>
                        <span className="font-mono text-xs text-[#182026]">
                          Tersedia {item.availableQuantity}/{item.quantity}
                        </span>
                      </div>
                    </div>
                    {can('inventory:write') && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditItem(item)}
                          className="p-2 rounded text-[#5C6770] hover:text-[#182026] hover:bg-[#F1EFE9] cursor-pointer"
                          aria-label={`Edit ${item.name}`}
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(item)}
                          className="p-2 rounded text-[#5C6770] hover:text-[#B91C1C] hover:bg-[#FEF2F2] cursor-pointer"
                          aria-label={`Hapus ${item.name}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )
      ) : loans.length === 0 ? (
        <EmptyState
          title="Belum ada riwayat peminjaman"
          description="Pengajuan peminjaman aset organisasi akan tercatat di sini beserta status pengembalian."
        />
      ) : (
        <div className="bg-white border border-[#E4E2DC] rounded-lg divide-y divide-[#E4E2DC]">
          {loans.map((l) => (
            <div key={l.id} className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-semibold text-[#182026]">
                    {l.itemName} ({l.quantity} unit)
                  </p>
                  <StatusText
                    tone={
                      l.status === 'dikembalikan'
                        ? 'success'
                        : l.status === 'dipinjam'
                          ? 'info'
                          : l.status === 'menunggu'
                            ? 'warning'
                            : 'danger'
                    }
                  >
                    {l.status.toUpperCase()}
                  </StatusText>
                </div>
                <p className="text-xs text-[#5C6770] mt-1">
                  Peminjam: <strong className="text-[#182026]">{l.borrowerName}</strong> · Keperluan: {l.purpose}
                </p>
                <p className="text-xs font-mono text-[#5C6770] mt-0.5">
                  Pinjam: {formatDateId(l.loanDate)} · Jatuh Tempo: {formatDateId(l.dueDate)}
                  {l.returnDate ? ` · Kembali: ${formatDateId(l.returnDate)}` : ''}
                </p>
              </div>
              {can('inventory:loan_approve') && (
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {l.status === 'menunggu' && (
                    <>
                      <Button type="button" size="sm" variant="secondary" onClick={() => handleLoanStatus(l.id, 'dipinjam')}>
                        Setujui Pinjam
                      </Button>
                      <Button type="button" size="sm" variant="outline" onClick={() => handleLoanStatus(l.id, 'ditolak')}>
                        Tolak
                      </Button>
                    </>
                  )}
                  {l.status === 'dipinjam' && (
                    <Button type="button" size="sm" variant="primary" onClick={() => handleLoanStatus(l.id, 'dikembalikan')}>
                      Tandai Dikembalikan
                    </Button>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Item Modal */}
      <Modal
        open={itemFormOpen}
        onClose={() => setItemFormOpen(false)}
        title={editingItem ? `Edit Barang: ${editingItem.name}` : 'Tambah Barang Inventaris'}
      >
        <form onSubmit={handleSaveItem} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Kode Inventaris" required>
              <Input
                required
                value={itemForm.itemCode}
                onChange={(e) => setItemForm({ ...itemForm, itemCode: e.target.value })}
                className="font-mono"
              />
            </FormField>
            <FormField label="Nama Barang" required>
              <Input
                required
                value={itemForm.name}
                onChange={(e) => setItemForm({ ...itemForm, name: e.target.value })}
              />
            </FormField>
            <FormField label="Kategori" required>
              <Select
                value={itemForm.category}
                onChange={(e) => setItemForm({ ...itemForm, category: e.target.value })}
              >
                <option value="Perlengkapan Acara">Perlengkapan Acara</option>
                <option value="Elektronik & Audio">Elektronik & Audio</option>
                <option value="Furnitur">Furnitur</option>
                <option value="Alat Lingkungan">Alat Lingkungan</option>
                <option value="Olahraga & Seni">Olahraga & Seni</option>
              </Select>
            </FormField>
            <FormField label="Jumlah Unit" required>
              <Input
                type="number"
                min={1}
                required
                value={itemForm.quantity}
                onChange={(e) => setItemForm({ ...itemForm, quantity: e.target.value })}
              />
            </FormField>
            <FormField label="Kondisi Barang" required>
              <Select
                value={itemForm.condition}
                onChange={(e) =>
                  setItemForm({ ...itemForm, condition: e.target.value as InventoryItem['condition'] })
                }
              >
                <option value="baik">Baik</option>
                <option value="perlu_perawatan">Perlu Perawatan</option>
                <option value="rusak">Rusak</option>
                <option value="tidak_tersedia">Tidak Tersedia</option>
              </Select>
            </FormField>
            <FormField label="Penanggung Jawab">
              <Select
                value={itemForm.picMemberId}
                onChange={(e) => setItemForm({ ...itemForm, picMemberId: e.target.value })}
              >
                <option value="">Pilih pengurus...</option>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.fullName}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField label="Tanggal Pembelian" required>
              <Input
                type="date"
                required
                value={itemForm.purchaseDate}
                onChange={(e) => setItemForm({ ...itemForm, purchaseDate: e.target.value })}
              />
            </FormField>
            <FormField label="Harga Pembelian (Rp)" required>
              <Input
                type="number"
                min={0}
                required
                value={itemForm.purchasePrice}
                onChange={(e) => setItemForm({ ...itemForm, purchasePrice: e.target.value })}
              />
            </FormField>
          </div>
          <FormField label="Lokasi Penyimpanan" required>
            <Input
              required
              value={itemForm.storageLocation}
              onChange={(e) => setItemForm({ ...itemForm, storageLocation: e.target.value })}
            />
          </FormField>
          <FormField label="Foto Barang">
            <FileUploader
              label="Unggah Foto Barang"
              accept="image/jpeg,image/png,image/webp"
              currentUrl={itemForm.photoUrl}
              onUploaded={(url) => setItemForm({ ...itemForm, photoUrl: url })}
            />
          </FormField>
          <FormField label="Catatan Kondisi">
            <Textarea
              rows={2}
              value={itemForm.notes}
              onChange={(e) => setItemForm({ ...itemForm, notes: e.target.value })}
            />
          </FormField>
          <div className="flex justify-end gap-2 pt-3 border-t border-[#E4E2DC]">
            <Button type="button" variant="outline" onClick={() => setItemFormOpen(false)}>
              Batal
            </Button>
            <Button type="submit" loading={saving}>
              Simpan Barang
            </Button>
          </div>
        </form>
      </Modal>

      {/* Loan Request Modal */}
      <Modal open={loanFormOpen} onClose={() => setLoanFormOpen(false)} title="Ajukan Peminjaman Inventaris">
        <form onSubmit={handleCreateLoan} className="space-y-4">
          <FormField label="Pilih Barang" required>
            <Select
              required
              value={loanForm.itemId}
              onChange={(e) => setLoanForm({ ...loanForm, itemId: e.target.value })}
            >
              <option value="">Pilih barang...</option>
              {items
                .filter((i) => i.availableQuantity > 0)
                .map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name} (Tersedia: {i.availableQuantity})
                  </option>
                ))}
            </Select>
          </FormField>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Nama Peminjam" required>
              <Input
                required
                value={loanForm.borrowerName}
                onChange={(e) => setLoanForm({ ...loanForm, borrowerName: e.target.value })}
              />
            </FormField>
            <FormField label="Jumlah Pinjam" required>
              <Input
                type="number"
                min={1}
                required
                value={loanForm.quantity}
                onChange={(e) => setLoanForm({ ...loanForm, quantity: e.target.value })}
              />
            </FormField>
            <FormField label="Tanggal Pinjam" required>
              <Input
                type="date"
                required
                value={loanForm.loanDate}
                onChange={(e) => setLoanForm({ ...loanForm, loanDate: e.target.value })}
              />
            </FormField>
            <FormField label="Tanggal Pengembalian" required>
              <Input
                type="date"
                required
                value={loanForm.dueDate}
                onChange={(e) => setLoanForm({ ...loanForm, dueDate: e.target.value })}
              />
            </FormField>
          </div>
          <FormField label="Keperluan Peminjaman" required>
            <Textarea
              required
              rows={2}
              value={loanForm.purpose}
              onChange={(e) => setLoanForm({ ...loanForm, purpose: e.target.value })}
            />
          </FormField>
          <div className="flex justify-end gap-2 pt-3 border-t border-[#E4E2DC]">
            <Button type="button" variant="outline" onClick={() => setLoanFormOpen(false)}>
              Batal
            </Button>
            <Button type="submit" loading={saving}>
              Kirim Permohonan
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDeleteItem}
        title="Hapus Barang Inventaris"
        message={`Hapus "${deleteTarget?.name}" (${deleteTarget?.itemCode}) dari inventaris?`}
      />
    </div>
  );
}
