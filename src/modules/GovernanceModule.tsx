import React, { useCallback, useEffect, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import {
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorState,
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
import { authFetch } from '../lib/firebase';

interface GovernanceNode {
  id: number;
  termLabel: string;
  memberId: number | null;
  officerName: string;
  memberName: string;
  memberCode: string;
  memberPhoto: string | null;
  positionLevel: number;
  roleTitle: string;
  divisionId: number | null;
  divisionName: string | null;
  parentPositionId: number | null;
  responsibilities: string;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
}

interface MemberOption {
  id: number;
  fullName: string;
  memberCode: string;
}

interface DivisionOption {
  id: number;
  name: string;
}

export function GovernanceModule() {
  const { can, orgConfig } = useAuth();
  const { showToast } = useToast();

  const [positions, setPositions] = useState<GovernanceNode[]>([]);
  const [members, setMembers] = useState<MemberOption[]>([]);
  const [divisions, setDivisions] = useState<DivisionOption[]>([]);
  const [termFilter, setTermFilter] = useState('aktif');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedNode, setSelectedNode] = useState<GovernanceNode | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingNode, setEditingNode] = useState<GovernanceNode | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<GovernanceNode | null>(null);

  const createDefaultForm = useCallback(
    () => ({
      termLabel: orgConfig.activePeriod || '2026-2027',
      memberId: '',
      officerName: '',
      positionLevel: '5',
      roleTitle: '',
      divisionId: '',
      parentPositionId: '',
      responsibilities: '',
      startDate: '2026-01-01',
      endDate: '2027-12-31',
      isCurrent: true,
    }),
    [orgConfig.activePeriod],
  );

  const [form, setForm] = useState(createDefaultForm);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [govRes, memRes, divRes] = await Promise.all([
        authFetch('/api/governance'),
        authFetch('/api/members?limit=100'),
        authFetch('/api/divisions'),
      ]);
      const govJson = (await govRes.json()) as { positions: GovernanceNode[]; error?: string };
      if (!govRes.ok) throw new Error(govJson.error || 'Gagal memuat struktur kepengurusan.');
      setPositions(govJson.positions);

      if (memRes.ok) {
        const memJson = (await memRes.json()) as { members: MemberOption[] };
        setMembers(memJson.members);
      }
      if (divRes.ok) {
        const divJson = (await divRes.json()) as { divisions: DivisionOption[] };
        setDivisions(divJson.divisions);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  function openCreateModal() {
    setEditingNode(null);
    setForm(createDefaultForm());
    setFormOpen(true);
  }

  function openEditModal(node: GovernanceNode) {
    setSelectedNode(null);
    setEditingNode(node);
    setForm({
      termLabel: node.termLabel,
      memberId: node.memberId ? String(node.memberId) : '',
      officerName: node.officerName || node.memberName,
      positionLevel: String(node.positionLevel),
      roleTitle: node.roleTitle,
      divisionId: node.divisionId ? String(node.divisionId) : '',
      parentPositionId: node.parentPositionId ? String(node.parentPositionId) : '',
      responsibilities: node.responsibilities,
      startDate: node.startDate,
      endDate: node.endDate,
      isCurrent: node.isCurrent,
    });
    setFormOpen(true);
  }

  function handleMemberSelect(memberIdStr: string) {
    const picked = members.find((m) => String(m.id) === memberIdStr);
    setForm((prev) => ({
      ...prev,
      memberId: memberIdStr,
      officerName: picked ? picked.fullName : prev.officerName,
    }));
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        termLabel: form.termLabel.trim(),
        memberId: form.memberId ? Number(form.memberId) : null,
        officerName: form.officerName.trim(),
        positionLevel: Number(form.positionLevel),
        roleTitle: form.roleTitle.trim(),
        divisionId: form.divisionId ? Number(form.divisionId) : null,
        parentPositionId: form.parentPositionId ? Number(form.parentPositionId) : null,
        responsibilities: form.responsibilities.trim(),
        startDate: form.startDate,
        endDate: form.endDate,
        isCurrent: form.isCurrent,
      };

      const url = editingNode ? `/api/governance/${editingNode.id}` : '/api/governance';
      const method = editingNode ? 'PATCH' : 'POST';

      const res = await authFetch(url, {
        method,
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Gagal menyimpan jabatan.');
      showToast(
        editingNode ? 'Data pengurus berhasil diperbarui' : 'Pengurus baru ditambahkan',
        'success',
      );
      setFormOpen(false);
      setEditingNode(null);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan jabatan', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    try {
      const res = await authFetch(`/api/governance/${deleteTarget.id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Gagal menghapus jabatan.');
      showToast('Jabatan dihapus dari struktur', 'success');
      if (selectedNode?.id === deleteTarget.id) setSelectedNode(null);
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus', 'error');
    }
  }

  const currentPositions = positions.filter((p) => p.isCurrent);
  const pastPositions = positions.filter((p) => !p.isCurrent);
  const shownPositions = termFilter === 'aktif' ? currentPositions : pastPositions;

  const level1 = currentPositions.filter((p) => p.positionLevel === 1);
  const level2 = currentPositions.filter((p) => p.positionLevel === 2);
  const level3 = currentPositions.filter((p) => p.positionLevel === 3);
  const level4 = currentPositions.filter((p) => p.positionLevel === 4);
  const level5 = currentPositions.filter((p) => p.positionLevel >= 5);

  const canWrite = can('governance:write');

  const renderNodeCard = (node: GovernanceNode, accent = false) => (
    <div
      key={node.id}
      role="button"
      tabIndex={0}
      onClick={() => setSelectedNode(node)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          setSelectedNode(node);
        }
      }}
      className={`text-left p-4 rounded-lg border transition-colors cursor-pointer w-full ${
        accent
          ? 'bg-[#1E3A34] text-white border-[#1E3A34] hover:bg-[#162C27]'
          : 'bg-white text-[#182026] border-[#E4E2DC] hover:border-[#182026]'
      }`}
    >
      <div className="flex items-center gap-3">
        <SafeImage
          src={node.memberPhoto}
          alt={node.memberName}
          className="w-10 h-10 rounded-md object-cover border border-black/10 shrink-0"
          fallbackText={node.memberName}
        />
        <div className="min-w-0 flex-1">
          <p className={`text-xs font-medium ${accent ? 'text-white/75' : 'text-[#A91D22]'}`}>
            {node.roleTitle}
          </p>
          <p className="text-sm font-semibold truncate">{node.memberName}</p>
          {node.divisionName && (
            <p className={`text-[11px] truncate ${accent ? 'text-white/70' : 'text-[#5C6770]'}`}>
              {node.divisionName}
            </p>
          )}
        </div>
        {canWrite && (
          <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => openEditModal(node)}
              className={`p-1.5 rounded transition-colors cursor-pointer ${
                accent
                  ? 'text-white/75 hover:text-white hover:bg-white/10'
                  : 'text-[#5C6770] hover:text-[#182026] hover:bg-[#F1EFE9]'
              }`}
              aria-label={`Ubah ${node.roleTitle}`}
              title="Ubah nama / jabatan"
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setDeleteTarget(node)}
              className={`p-1.5 rounded transition-colors cursor-pointer ${
                accent
                  ? 'text-white/75 hover:text-white hover:bg-white/10'
                  : 'text-[#5C6770] hover:text-[#B91C1C] hover:bg-[#FEF2F2]'
              }`}
              aria-label={`Hapus ${node.roleTitle}`}
              title="Hapus pengurus"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="bg-white border border-[#E4E2DC] rounded-lg p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setTermFilter('aktif')}
            className={`h-9 px-3.5 rounded-md text-xs font-semibold cursor-pointer ${
              termFilter === 'aktif' ? 'bg-[#1E3A34] text-white' : 'bg-[#F1EFE9] text-[#5C6770]'
            }`}
          >
            Kepengurusan Aktif ({orgConfig.activePeriod})
          </button>
          <button
            type="button"
            onClick={() => setTermFilter('riwayat')}
            className={`h-9 px-3.5 rounded-md text-xs font-semibold cursor-pointer ${
              termFilter === 'riwayat' ? 'bg-[#1E3A34] text-white' : 'bg-[#F1EFE9] text-[#5C6770]'
            }`}
          >
            Riwayat Pergantian ({pastPositions.length})
          </button>
        </div>

        {canWrite && (
          <Button type="button" size="sm" onClick={openCreateModal}>
            <Plus className="w-3.5 h-3.5" />
            Tambah Pengurus
          </Button>
        )}
      </div>

      {loading ? (
        <LoadingState rows={5} />
      ) : error ? (
        <ErrorState message={error} onRetry={loadData} />
      ) : shownPositions.length === 0 ? (
        <EmptyState
          title="Belum ada data kepengurusan"
          description="Tambahkan struktur pengurus untuk masa bakti yang dipilih."
          actionLabel={canWrite ? 'Tambah Pengurus' : undefined}
          onAction={canWrite ? openCreateModal : undefined}
        />
      ) : termFilter === 'aktif' ? (
        <div className="space-y-6">
          {/* Organizational Chart Visual Hierarchy */}
          <section className="bg-white border border-[#E4E2DC] rounded-lg p-5 md:p-6">
            <div className="mb-6">
              <h2 className="font-display text-lg font-bold text-[#182026]">
                Struktur Kepengurusan Inti · {orgConfig.activePeriod}
              </h2>
              <p className="text-xs text-[#5C6770] mt-0.5">
                Klik jabatan untuk melihat detail tugas{canWrite ? ', atau klik ikon pensil/hapus untuk mengubah susunan pengurus.' : '.'}
              </p>
            </div>

            <div className="space-y-5">
              {/* Level 1: Penanggung Jawab */}
              {level1.length > 0 && (
                <div className="flex flex-col items-center">
                  <p className="text-[11px] font-semibold text-[#5C6770] mb-2">
                    Penanggung Jawab
                  </p>
                  <div className="w-full max-w-sm space-y-2">{level1.map((n) => renderNodeCard(n))}</div>
                  {(level2.length > 0 || level3.length > 0 || level4.length > 0) && (
                    <div className="w-px h-6 bg-[#D5D1C8]" />
                  )}
                </div>
              )}

              {/* Level 2: Ketua Karang Taruna */}
              {level2.length > 0 && (
                <div className="flex flex-col items-center">
                  <div className="w-full max-w-sm space-y-2">{level2.map((n) => renderNodeCard(n, true))}</div>
                  {(level3.length > 0 || level4.length > 0) && <div className="w-px h-6 bg-[#D5D1C8]" />}
                </div>
              )}

              {/* Level 3: Wakil Ketua */}
              {level3.length > 0 && (
                <div className="flex flex-col items-center">
                  <div className="w-full max-w-sm space-y-2">{level3.map((n) => renderNodeCard(n))}</div>
                  {level4.length > 0 && <div className="w-px h-6 bg-[#D5D1C8]" />}
                </div>
              )}

              {/* Level 4: Sekretaris & Bendahara */}
              {level4.length > 0 && (
                <div>
                  <p className="text-[11px] font-semibold text-[#5C6770] text-center mb-3">
                    Pengurus Harian Inti
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 max-w-3xl mx-auto">
                    {level4.map((n) => renderNodeCard(n))}
                  </div>
                </div>
              )}

              {/* Level 5+: Koordinator / Seksi Tambahan */}
              {level5.length > 0 && (
                <div className="pt-4 border-t border-[#E4E2DC]">
                  <p className="text-[11px] font-semibold text-[#5C6770] text-center mb-3">
                    Koordinator Bidang & Seksi
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {level5.map((n) => renderNodeCard(n))}
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* Division Mandate Table */}
          <section className="bg-white border border-[#E4E2DC] rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E4E2DC] flex items-center justify-between gap-3">
              <h3 className="font-display text-base font-semibold text-[#182026]">
                Rincian Jabatan & Tugas Pengurus
              </h3>
              {canWrite && (
                <Button type="button" variant="outline" size="sm" onClick={openCreateModal}>
                  <Plus className="w-3.5 h-3.5" />
                  Tambah
                </Button>
              )}
            </div>
            <div className="divide-y divide-[#E4E2DC]">
              {currentPositions.map((p) => (
                <div key={p.id} className="px-5 py-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-[#182026]">{p.roleTitle}</span>
                      <span className="text-xs text-[#5C6770]">·</span>
                      <span className="text-sm font-semibold text-[#A91D22]">{p.memberName}</span>
                    </div>
                    <p className="text-xs text-[#5C6770] max-w-3xl">{p.responsibilities}</p>
                  </div>
                  {canWrite && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditModal(p)}
                        className="p-2 rounded text-[#5C6770] hover:text-[#182026] hover:bg-[#F1EFE9] cursor-pointer"
                        aria-label={`Ubah ${p.roleTitle}`}
                        title="Ubah nama / jabatan"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(p)}
                        className="p-2 rounded text-[#5C6770] hover:text-[#B91C1C] hover:bg-[#FEF2F2] cursor-pointer"
                        aria-label={`Hapus ${p.roleTitle}`}
                        title="Hapus pengurus"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>
        </div>
      ) : (
        <div className="bg-white border border-[#E4E2DC] rounded-lg divide-y divide-[#E4E2DC]">
          {pastPositions.map((p) => (
            <div key={p.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <StatusText tone="neutral">{p.termLabel}</StatusText>
                  <p className="text-sm font-semibold text-[#182026]">
                    {p.roleTitle} — {p.memberName}
                  </p>
                </div>
                <p className="text-xs text-[#5C6770] mt-1">{p.responsibilities}</p>
              </div>
              {canWrite && (
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEditModal(p)}
                    className="p-2 rounded text-[#5C6770] hover:text-[#182026] hover:bg-[#F1EFE9] cursor-pointer"
                    aria-label={`Ubah ${p.roleTitle}`}
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(p)}
                    className="p-2 rounded text-[#5C6770] hover:text-[#B91C1C] hover:bg-[#FEF2F2] cursor-pointer"
                    aria-label={`Hapus ${p.roleTitle}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Node Detail Modal */}
      <Modal
        open={Boolean(selectedNode)}
        onClose={() => setSelectedNode(null)}
        title={selectedNode?.roleTitle || ''}
        subtitle={selectedNode ? `${selectedNode.memberName} (${selectedNode.memberCode})` : ''}
        maxWidth="max-w-lg"
      >
        {selectedNode && (
          <div className="space-y-4 text-sm">
            <div className="flex items-center gap-3">
              <SafeImage
                src={selectedNode.memberPhoto}
                alt={selectedNode.memberName}
                className="w-12 h-12 rounded-lg object-cover border border-[#E4E2DC]"
                fallbackText={selectedNode.memberName}
              />
              <div>
                <p className="font-semibold text-[#182026]">{selectedNode.memberName}</p>
                <p className="text-xs text-[#5C6770]">
                  Masa Bakti {selectedNode.termLabel} · {selectedNode.divisionName || 'Pengurus Inti'}
                </p>
              </div>
            </div>
            <div>
              <p className="text-xs font-semibold text-[#5C6770]">Tanggung Jawab Jabatan</p>
              <p className="text-sm text-[#182026] mt-1 leading-relaxed">{selectedNode.responsibilities}</p>
            </div>
            {canWrite && (
              <div className="flex justify-end gap-2 pt-3 border-t border-[#E4E2DC]">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const target = selectedNode;
                    setSelectedNode(null);
                    setDeleteTarget(target);
                  }}
                >
                  <Trash2 className="w-3.5 h-3.5 text-[#B91C1C]" />
                  Hapus
                </Button>
                <Button type="button" size="sm" onClick={() => openEditModal(selectedNode)}>
                  <Pencil className="w-3.5 h-3.5" />
                  Ubah Pengurus
                </Button>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Add / Edit Governance Role Modal */}
      <Modal
        open={formOpen}
        onClose={() => {
          setFormOpen(false);
          setEditingNode(null);
        }}
        title={editingNode ? 'Ubah Data Pengurus' : 'Tambah Jabatan Pengurus'}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Nama Pengurus" required>
              <Input
                required
                value={form.officerName}
                onChange={(e) => setForm({ ...form, officerName: e.target.value })}
                placeholder="Contoh: Arrofi. R"
              />
            </FormField>
            <FormField label="Tautkan Anggota (Opsional)">
              <Select
                value={form.memberId}
                onChange={(e) => handleMemberSelect(e.target.value)}
              >
                <option value="">Input nama manual / non-anggota</option>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.fullName} ({m.memberCode})
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField label="Nama Jabatan" required>
              <Input
                required
                value={form.roleTitle}
                onChange={(e) => setForm({ ...form, roleTitle: e.target.value })}
                placeholder="Contoh: Sekretaris / Seksi Keamanan"
              />
            </FormField>
            <FormField label="Tingkat Hierarki" required>
              <Select
                value={form.positionLevel}
                onChange={(e) => setForm({ ...form, positionLevel: e.target.value })}
              >
                <option value="1">1 — Penanggung Jawab (Ketua RT)</option>
                <option value="2">2 — Ketua Karang Taruna</option>
                <option value="3">3 — Wakil Ketua</option>
                <option value="4">4 — Sekretaris / Bendahara</option>
                <option value="5">5 — Koordinator / Seksi Bidang</option>
              </Select>
            </FormField>
            <FormField label="Bidang / Divisi (Opsional)">
              <Select
                value={form.divisionId}
                onChange={(e) => setForm({ ...form, divisionId: e.target.value })}
              >
                <option value="">Pengurus Inti (Lintas Bidang)</option>
                {divisions.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField label="Masa Jabatan" required>
              <Input
                required
                value={form.termLabel}
                onChange={(e) => setForm({ ...form, termLabel: e.target.value })}
                placeholder="2026-2027"
              />
            </FormField>
            <FormField label="Status Periode">
              <Select
                value={form.isCurrent ? 'aktif' : 'riwayat'}
                onChange={(e) => setForm({ ...form, isCurrent: e.target.value === 'aktif' })}
              >
                <option value="aktif">Periode Aktif Saat Ini</option>
                <option value="riwayat">Arsip Periode Sebelumnya</option>
              </Select>
            </FormField>
          </div>

          <FormField label="Uraian Tugas & Tanggung Jawab">
            <Textarea
              rows={3}
              value={form.responsibilities}
              onChange={(e) => setForm({ ...form, responsibilities: e.target.value })}
              placeholder="Tugas pokok dan wewenang jabatan..."
            />
          </FormField>

          <div className="flex justify-end gap-2 pt-3 border-t border-[#E4E2DC]">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setFormOpen(false);
                setEditingNode(null);
              }}
            >
              Batal
            </Button>
            <Button type="submit" loading={saving}>
              {editingNode ? 'Simpan Perubahan' : 'Simpan Jabatan'}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Hapus Jabatan Pengurus"
        message={`Hapus posisi "${deleteTarget?.roleTitle}" atas nama ${deleteTarget?.memberName}?`}
      />
    </div>
  );
}
