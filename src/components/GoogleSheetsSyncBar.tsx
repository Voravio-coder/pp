import { useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  FileSpreadsheet,
  RefreshCw,
  AlertTriangle,
} from 'lucide-react';
import { Button, ConfirmDialog, StatusText, useToast } from './ui';
import { useAuth } from '../context/AuthContext';
import { formatDateTimeId } from '../lib/export';
import { syncFinancialRecordsToGoogleSheets } from '../lib/google-sheets';

interface GoogleSheetsSyncBarProps {
  activityId?: number;
  activityTitle?: string;
  syncStatus?: string | null;
  lastSyncedAt?: string | null;
  syncError?: string | null;
  onSynced?: () => Promise<void> | void;
}

export function GoogleSheetsSyncBar({
  activityId,
  activityTitle,
  syncStatus,
  lastSyncedAt,
  syncError,
  onSynced,
}: GoogleSheetsSyncBarProps) {
  const { can, orgConfig, sheetsConnected, connectGoogleSheets, markSheetsDisconnected, refreshSession } =
    useAuth();
  const { showToast } = useToast();

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const effectiveStatus = syncStatus || (orgConfig.sheetsLastSyncedAt ? 'tersinkron' : 'belum_disinkronkan');
  const effectiveTime = lastSyncedAt || orgConfig.sheetsLastSyncedAt || null;
  const effectiveError = syncError || orgConfig.sheetsLastSyncError || null;

  async function handleConnectAndAskSync() {
    try {
      await connectGoogleSheets();
      showToast('Akun Google Sheets terhubung', 'success');
      setConfirmOpen(true);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Gagal menghubungkan izin Google Sheets.',
        'error',
      );
    }
  }

  async function handleExecuteSync() {
    setConfirmOpen(false);
    setSyncing(true);
    try {
      const token = sheetsConnected ? undefined : await connectGoogleSheets();
      const res = await syncFinancialRecordsToGoogleSheets({
        accessToken: token,
        activityId,
        scope: activityId ? 'agenda' : 'full',
      });
      await refreshSession();
      if (onSynced) await onSynced();
      showToast(
        `Berhasil menyinkronkan ${res.syncedWorksheets.length} worksheet (${res.rowsSynced} baris) ke Google Sheets.`,
        'success',
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sinkronisasi gagal';
      if (msg === 'GOOGLE_TOKEN_EXPIRED' || msg === 'GOOGLE_NOT_CONNECTED') {
        markSheetsDisconnected();
        showToast('Sesi Google Sheets perlu dihubungkan ulang. Klik Hubungkan Google Sheets.', 'error');
      } else {
        showToast(`Sinkronisasi gagal: ${msg}. Data tetap aman di database.`, 'error');
      }
      if (onSynced) await onSynced();
    } finally {
      setSyncing(false);
    }
  }

  return (
    <>
      <div className="bg-white border border-[#E4E2DC] rounded-lg px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-md bg-[#F0FDF4] border border-[#BBF7D0] flex items-center justify-center shrink-0 text-[#15803D]">
            <FileSpreadsheet className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-xs font-semibold text-[#182026]">
                Google Sheets: KUMPULAN REMAJA RT 11 RW 12 — FINANCIAL RECORDS
              </p>
              <StatusText
                tone={
                  effectiveStatus === 'tersinkron'
                    ? 'success'
                    : effectiveStatus === 'gagal'
                      ? 'danger'
                      : 'warning'
                }
              >
                {effectiveStatus === 'tersinkron'
                  ? 'Tersinkron'
                  : effectiveStatus === 'gagal'
                    ? 'Perlu Sinkron Ulang'
                    : 'Menunggu Sinkronisasi'}
              </StatusText>
            </div>
            <p className="text-[11px] text-[#5C6770] mt-0.5 truncate">
              {effectiveTime
                ? `Sinkronisasi terakhir: ${formatDateTimeId(effectiveTime)}`
                : 'Belum pernah disinkronkan ke Google Sheets'}
              {effectiveError ? ` · Catatan: ${effectiveError}` : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {orgConfig.sheetsSpreadsheetUrl && orgConfig.sheetsSpreadsheetUrl.startsWith('https://') && (
            <a
              href={orgConfig.sheetsSpreadsheetUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md border border-[#E4E2DC] bg-[#FAF9F6] hover:bg-[#F1EFE9] text-xs font-medium text-[#182026]"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Buka Spreadsheet
            </a>
          )}

          {can('finance:write') &&
            (!sheetsConnected ? (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                loading={syncing}
                onClick={handleConnectAndAskSync}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Hubungkan & Sinkronkan Sheets
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                variant="outline"
                loading={syncing}
                onClick={() => setConfirmOpen(true)}
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Sinkronkan Sekarang
              </Button>
            ))}
        </div>
      </div>

      {effectiveStatus === 'gagal' && (
        <div className="bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-4 py-2.5 flex items-center gap-2.5 text-xs text-[#991B1B]">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>
            Sinkronisasi Google Sheets sebelumnya belum berhasil. Seluruh transaksi tetap tersimpan aman di
            database utama dan dapat dicoba sinkronkan ulang kapan saja.
          </span>
        </div>
      )}

      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={handleExecuteSync}
        variant="primary"
        confirmLabel="Ya, Sinkronkan Data"
        title="Konfirmasi Sinkronisasi Google Sheets"
        message={
          activityId && activityTitle
            ? `Perbarui spreadsheet "KUMPULAN REMAJA RT 11 RW 12 — FINANCIAL RECORDS" pada worksheet "Ringkasan Organisasi", "Semua Transaksi", dan worksheet khusus agenda "${activityTitle}" sesuai catatan terbaru di database?`
            : 'Perbarui seluruh worksheet pada spreadsheet "KUMPULAN REMAJA RT 11 RW 12 — FINANCIAL RECORDS" (Ringkasan Organisasi, Semua Transaksi, dan seluruh worksheet agenda) dengan data terbaru dari database?'
        }
      />
    </>
  );
}
