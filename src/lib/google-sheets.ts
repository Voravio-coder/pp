import { authFetch, clearGoogleAccessToken, getGoogleAccessToken } from './firebase';

const SPREADSHEET_TITLE = 'KUMPULAN REMAJA RT 11 RW 12 — FINANCIAL RECORDS';
const SHEETS_API = 'https://sheets.googleapis.com/v4/spreadsheets';
const DRIVE_API = 'https://www.googleapis.com/drive/v3/files';

interface SyncAgendaBundle {
  activity: {
    id: number;
    title: string;
    startAt: string;
    endAt: string;
    picName: string | null;
    budgetPlanned: number;
    contributionPerPerson: number;
    paymentDeadline: string | null;
    status: string;
  };
  participants: Array<{
    id: number;
    displayName: string;
    targetContribution: number;
    confirmedPaid: number;
    paymentStatus: string;
  }>;
  incomeTransactions: Array<{
    id: number;
    txCode: string;
    sourceOrTarget: string;
    txDate: string;
    amount: number;
    paymentMethod: string;
    status: string;
    description: string;
  }>;
  expenseTransactions: Array<{
    id: number;
    txCode: string;
    sourceOrTarget: string;
    category: string;
    txDate: string;
    amount: number;
    picName: string | null;
    status: string;
    description: string;
  }>;
  analytics: {
    totalParticipants: number;
    lunasCount: number;
    sebagianCount: number;
    belumBayarCount: number;
    totalIncome: number;
    totalExpense: number;
    remainingBalance: number;
    targetFund: number;
  };
}

interface SyncBundleResponse {
  orgSettings: {
    orgName: string;
    subUnit: string;
    activePeriod: string;
    sheetsSpreadsheetId: string | null;
    sheetsSpreadsheetUrl: string | null;
  } | null;
  kasSummary: {
    balance: number;
    totalIncome: number;
    totalExpense: number;
    pendingCount: number;
  };
  allTransactions: Array<{
    id: number;
    txCode: string;
    type: string;
    category: string;
    sourceOrTarget: string;
    txDate: string;
    amount: number;
    description: string;
    activityId: number | null;
    activityTitle: string | null;
    paymentMethod: string;
    picName: string | null;
    status: string;
    isLocked: boolean;
  }>;
  agendas: SyncAgendaBundle[];
}

export function sanitizeWorksheetTitle(raw: string): string {
  const cleaned = raw.replace(/[[\]:*?/\\]/g, ' ').replace(/\s+/g, ' ').trim();
  return (cleaned || 'Agenda').slice(0, 95);
}

function escapeSheetRange(title: string, cellRange = 'A1:Z2000'): string {
  const escaped = title.replace(/'/g, "''");
  return `'${escaped}'!${cellRange}`;
}

async function googleFetch(url: string, accessToken: string, init: RequestInit = {}) {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(init.headers || {}),
    },
  });
  if (res.status === 401) {
    clearGoogleAccessToken();
    throw new Error('GOOGLE_TOKEN_EXPIRED');
  }
  return res;
}

interface SpreadsheetMetadata {
  spreadsheetId: string;
  spreadsheetUrl: string;
  sheets: Array<{ properties: { sheetId: number; title: string } }>;
}

async function getOrCreateSpreadsheet(
  accessToken: string,
  existingId: string | null,
): Promise<SpreadsheetMetadata> {
  if (existingId) {
    const check = await googleFetch(
      `${SHEETS_API}/${existingId}?fields=spreadsheetId,spreadsheetUrl,sheets(properties(sheetId,title))`,
      accessToken,
    );
    if (check.ok) {
      return (await check.json()) as SpreadsheetMetadata;
    }
  }

  // Search Drive (only files created/opened by this app via drive.file scope)
  const searchQuery = encodeURIComponent(
    `name = '${SPREADSHEET_TITLE.replace(/'/g, "\\'")}' and mimeType = 'application/vnd.google-apps.spreadsheet' and trashed = false`,
  );
  const driveRes = await googleFetch(
    `${DRIVE_API}?q=${searchQuery}&fields=files(id,name,webViewLink)&pageSize=5`,
    accessToken,
  );
  if (driveRes.ok) {
    const driveData = (await driveRes.json()) as {
      files?: Array<{ id: string; webViewLink?: string }>;
    };
    const found = driveData.files?.[0];
    if (found?.id) {
      const metaRes = await googleFetch(
        `${SHEETS_API}/${found.id}?fields=spreadsheetId,spreadsheetUrl,sheets(properties(sheetId,title))`,
        accessToken,
      );
      if (metaRes.ok) {
        const meta = (await metaRes.json()) as SpreadsheetMetadata;
        await authFetch('/api/sheets/config', {
          method: 'PATCH',
          body: JSON.stringify({
            spreadsheetId: meta.spreadsheetId,
            spreadsheetUrl: meta.spreadsheetUrl,
          }),
        });
        return meta;
      }
    }
  }

  // Create new spreadsheet
  const createRes = await googleFetch(SHEETS_API, accessToken, {
    method: 'POST',
    body: JSON.stringify({
      properties: {
        title: SPREADSHEET_TITLE,
        locale: 'id_ID',
        timeZone: 'Asia/Jakarta',
      },
      sheets: [
        { properties: { title: 'Ringkasan Organisasi', gridProperties: { frozenRowCount: 1 } } },
        { properties: { title: 'Semua Transaksi', gridProperties: { frozenRowCount: 1 } } },
      ],
    }),
  });

  if (!createRes.ok) {
    const errText = await createRes.text();
    throw new Error(`Gagal membuat Google Spreadsheet: ${errText}`);
  }

  const created = (await createRes.json()) as SpreadsheetMetadata;
  await authFetch('/api/sheets/config', {
    method: 'PATCH',
    body: JSON.stringify({
      spreadsheetId: created.spreadsheetId,
      spreadsheetUrl: created.spreadsheetUrl,
    }),
  });
  return created;
}

function buildOrgSummaryRows(bundle: SyncBundleResponse): Array<Array<string | number>> {
  const org = bundle.orgSettings;
  const rows: Array<Array<string | number>> = [
    ['KUMPULAN REMAJA RT 11 / RW 12 — LAPORAN KEUANGAN TERPADU'],
    ['Organisasi', org?.orgName || 'Kumpulan Remaja', 'Unit', org?.subUnit || 'RT 11 / RW 12 Taman Edelweiss'],
    ['Periode', org?.activePeriod || '-', 'Terakhir Sinkron', new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })],
    [],
    ['RINGKASAN KAS ORGANISASI (TRANSAKSI DISETUJUI)'],
    ['Saldo Kas Organisasi (Rp)', bundle.kasSummary.balance],
    ['Total Pemasukan Disetujui (Rp)', bundle.kasSummary.totalIncome],
    ['Total Pengeluaran Disetujui (Rp)', bundle.kasSummary.totalExpense],
    ['Transaksi Menunggu Verifikasi', bundle.kasSummary.pendingCount],
    [],
    ['REKAPITULASI KEUANGAN PER AGENDA'],
    [
      'ID Agenda',
      'Nama Agenda',
      'Tanggal Mulai',
      'Tanggal Selesai',
      'Penanggung Jawab',
      'Target Dana (Rp)',
      'Total Pemasukan (Rp)',
      'Total Pengeluaran (Rp)',
      'Sisa Dana (Rp)',
      'Peserta Lunas / Total',
      'Status Agenda',
    ],
  ];

  for (const ag of bundle.agendas) {
    rows.push([
      ag.activity.id,
      ag.activity.title,
      ag.activity.startAt.slice(0, 10),
      ag.activity.endAt.slice(0, 10),
      ag.activity.picName || '-',
      ag.analytics.targetFund,
      ag.analytics.totalIncome,
      ag.analytics.totalExpense,
      ag.analytics.remainingBalance,
      `${ag.analytics.lunasCount}/${ag.analytics.totalParticipants}`,
      ag.activity.status.toUpperCase(),
    ]);
  }
  return rows;
}

function buildAllTransactionsRows(bundle: SyncBundleResponse): Array<Array<string | number>> {
  const rows: Array<Array<string | number>> = [
    [
      'ID Transaksi',
      'Kode Transaksi',
      'Tanggal',
      'Jenis',
      'Kategori',
      'Agenda Terkait',
      'Sumber / Tujuan',
      'Penanggung Jawab',
      'Metode Pembayaran',
      'Nominal (Rp)',
      'Status',
      'Kunci Agenda',
      'Keterangan',
    ],
  ];

  // Keyed uniquely by database transaction ID so updates/corrections never duplicate rows
  const seenIds = new Set<number>();
  for (const tx of bundle.allTransactions) {
    if (seenIds.has(tx.id)) continue;
    seenIds.add(tx.id);
    rows.push([
      `TX-${tx.id}`,
      tx.txCode,
      tx.txDate,
      tx.type === 'pemasukan' ? 'Pemasukan' : 'Pengeluaran',
      tx.category,
      tx.activityTitle || 'Kas Umum Organisasi',
      tx.sourceOrTarget,
      tx.picName || '-',
      tx.paymentMethod || 'Tunai',
      tx.amount,
      tx.status.toUpperCase(),
      tx.isLocked ? 'Terkunci' : 'Terbuka',
      tx.description,
    ]);
  }
  return rows;
}

function buildAgendaWorksheetRows(ag: SyncAgendaBundle): Array<Array<string | number>> {
  const rows: Array<Array<string | number>> = [
    ['IDENTITAS AGENDA'],
    ['Nama Agenda', ag.activity.title],
    ['Tanggal Mulai', ag.activity.startAt.slice(0, 10), 'Tanggal Selesai', ag.activity.endAt.slice(0, 10)],
    ['Penanggung Jawab', ag.activity.picName || '-', 'Status Agenda', ag.activity.status.toUpperCase()],
    ['Target Dana (Rp)', ag.analytics.targetFund, 'Patungan / Orang (Rp)', ag.activity.contributionPerPerson],
    ['Batas Pembayaran', ag.activity.paymentDeadline || '-'],
    [],
    ['RINGKASAN KEUANGAN AGENDA'],
    ['Total Peserta', ag.analytics.totalParticipants, 'Sudah Lunas', ag.analytics.lunasCount],
    ['Pembayaran Sebagian', ag.analytics.sebagianCount, 'Belum Bayar', ag.analytics.belumBayarCount],
    ['Total Pemasukan (Rp)', ag.analytics.totalIncome, 'Total Pengeluaran (Rp)', ag.analytics.totalExpense],
    ['Sisa Dana Agenda (Rp)', ag.analytics.remainingBalance],
    [],
    ['PEMBAYARAN & PATUNGAN PESERTA'],
    [
      'ID Transaksi',
      'Kode Transaksi',
      'Nama Peserta',
      'Tanggal Pembayaran',
      'Nominal (Rp)',
      'Metode Pembayaran',
      'Status Verifikasi',
      'Keterangan',
    ],
  ];

  if (ag.incomeTransactions.length === 0) {
    rows.push(['-', '-', 'Belum ada catatan pembayaran', '-', 0, '-', '-', '-']);
  } else {
    for (const p of ag.incomeTransactions) {
      rows.push([
        `TX-${p.id}`,
        p.txCode,
        p.sourceOrTarget,
        p.txDate,
        p.amount,
        p.paymentMethod || 'Tunai',
        p.status.toUpperCase(),
        p.description,
      ]);
    }
  }

  rows.push([]);
  rows.push(['STATUS KONTRIBUSI PER PESERTA']);
  rows.push(['Nama Peserta', 'Target Patungan (Rp)', 'Total Terbayar (Rp)', 'Status Patungan']);
  for (const part of ag.participants) {
    rows.push([
      part.displayName,
      part.targetContribution,
      part.confirmedPaid,
      part.paymentStatus.replace('_', ' ').toUpperCase(),
    ]);
  }

  rows.push([]);
  rows.push(['PENGELUARAN AGENDA']);
  rows.push([
    'ID Transaksi',
    'Kode Transaksi',
    'Tanggal',
    'Nama Barang / Keperluan',
    'Kategori',
    'Nominal (Rp)',
    'Penanggung Jawab',
    'Status',
    'Keterangan',
  ]);

  if (ag.expenseTransactions.length === 0) {
    rows.push(['-', '-', '-', 'Belum ada catatan pengeluaran', '-', 0, '-', '-', '-']);
  } else {
    for (const e of ag.expenseTransactions) {
      rows.push([
        `TX-${e.id}`,
        e.txCode,
        e.txDate,
        e.sourceOrTarget,
        e.category,
        e.amount,
        e.picName || '-',
        e.status.toUpperCase(),
        e.description,
      ]);
    }
  }

  return rows;
}

export interface SyncExecutionResult {
  spreadsheetId: string;
  spreadsheetUrl: string;
  syncedWorksheets: string[];
  rowsSynced: number;
}

export async function syncFinancialRecordsToGoogleSheets(options?: {
  accessToken?: string;
  activityId?: number;
  scope?: 'full' | 'agenda' | 'transaction';
}): Promise<SyncExecutionResult> {
  const token = options?.accessToken || getGoogleAccessToken();
  if (!token) {
    throw new Error('GOOGLE_NOT_CONNECTED');
  }

  const scope = options?.scope ?? (options?.activityId ? 'agenda' : 'full');
  const query = options?.activityId ? `?activityId=${options.activityId}` : '';

  const bundleRes = await authFetch(`/api/sheets/sync-bundle${query}`);
  const bundle = (await bundleRes.json()) as SyncBundleResponse & { error?: string };
  if (!bundleRes.ok) {
    throw new Error(bundle.error || 'Gagal mengambil data organisasi untuk sinkronisasi.');
  }

  let spreadsheetId = bundle.orgSettings?.sheetsSpreadsheetId ?? null;
  let worksheetLabel = 'Ringkasan & Semua Transaksi';

  try {
    const meta = await getOrCreateSpreadsheet(token, spreadsheetId);
    spreadsheetId = meta.spreadsheetId;

    const existingTitles = new Map<string, number>();
    for (const s of meta.sheets) {
      existingTitles.set(s.properties.title, s.properties.sheetId);
    }

    const requiredTabs: Array<{ title: string; values: Array<Array<string | number>> }> = [
      { title: 'Ringkasan Organisasi', values: buildOrgSummaryRows(bundle) },
      { title: 'Semua Transaksi', values: buildAllTransactionsRows(bundle) },
    ];

    for (const ag of bundle.agendas) {
      const baseTitle = sanitizeWorksheetTitle(ag.activity.title);
      // Avoid collision with system tabs
      const tabTitle =
        baseTitle === 'Ringkasan Organisasi' || baseTitle === 'Semua Transaksi'
          ? `${baseTitle.slice(0, 80)} #${ag.activity.id}`
          : baseTitle;
      requiredTabs.push({
        title: tabTitle,
        values: buildAgendaWorksheetRows(ag),
      });
    }

    worksheetLabel = requiredTabs.map((t) => t.title).join(', ').slice(0, 140);

    // Ensure missing worksheets exist
    const addRequests = requiredTabs
      .filter((t) => !existingTitles.has(t.title))
      .map((t) => ({
        addSheet: {
          properties: {
            title: t.title,
          },
        },
      }));

    if (addRequests.length > 0) {
      const addRes = await googleFetch(`${SHEETS_API}/${spreadsheetId}:batchUpdate`, token, {
        method: 'POST',
        body: JSON.stringify({ requests: addRequests }),
      });
      if (!addRes.ok) {
        const errText = await addRes.text();
        throw new Error(`Gagal membuat worksheet baru: ${errText}`);
      }
    }

    // Clear target sheets first so corrected/deleted rows never leave duplicates or stale cells
    const clearRanges = requiredTabs.map((t) => escapeSheetRange(t.title, 'A1:Z2000'));
    await googleFetch(`${SHEETS_API}/${spreadsheetId}/values:batchClear`, token, {
      method: 'POST',
      body: JSON.stringify({ ranges: clearRanges }),
    });

    // Write clean canonical rows
    const dataUpdates = requiredTabs.map((t) => ({
      range: escapeSheetRange(t.title, 'A1'),
      majorDimension: 'ROWS',
      values: t.values,
    }));

    const writeRes = await googleFetch(`${SHEETS_API}/${spreadsheetId}/values:batchUpdate`, token, {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: dataUpdates,
      }),
    });

    if (!writeRes.ok) {
      const errText = await writeRes.text();
      throw new Error(`Gagal menulis data ke Google Sheets: ${errText}`);
    }

    // Apply clean formatting (headers, Rp currency format, auto-resize columns)
    try {
      const refreshedMetaRes = await googleFetch(
        `${SHEETS_API}/${spreadsheetId}?fields=sheets(properties(sheetId,title))`,
        token,
      );
      if (refreshedMetaRes.ok) {
        const refreshedMeta = (await refreshedMetaRes.json()) as SpreadsheetMetadata;
        const sheetIdByTitle = new Map(refreshedMeta.sheets.map((s) => [s.properties.title, s.properties.sheetId]));
        const formatRequests: Array<Record<string, unknown>> = [];

        const txSheetId = sheetIdByTitle.get('Semua Transaksi');
        if (txSheetId !== undefined) {
          formatRequests.push(
            {
              repeatCell: {
                range: { sheetId: txSheetId, startRowIndex: 0, endRowIndex: 1, startColumnIndex: 0, endColumnIndex: 13 },
                cell: {
                  userEnteredFormat: {
                    backgroundColor: { red: 0.118, green: 0.227, blue: 0.204 },
                    textFormat: { bold: true, foregroundColor: { red: 1, green: 1, blue: 1 } },
                    horizontalAlignment: 'LEFT',
                  },
                },
                fields: 'userEnteredFormat(backgroundColor,textFormat,horizontalAlignment)',
              },
            },
            {
              repeatCell: {
                range: { sheetId: txSheetId, startRowIndex: 1, endRowIndex: 1000, startColumnIndex: 9, endColumnIndex: 10 },
                cell: {
                  userEnteredFormat: {
                    numberFormat: { type: 'CURRENCY', pattern: '"Rp"#,##0' },
                  },
                },
                fields: 'userEnteredFormat.numberFormat',
              },
            },
          );
        }

        const summarySheetId = sheetIdByTitle.get('Ringkasan Organisasi');
        if (summarySheetId !== undefined) {
          formatRequests.push(
            {
              repeatCell: {
                range: { sheetId: summarySheetId, startRowIndex: 0, endRowIndex: 1, startColumnIndex: 0, endColumnIndex: 11 },
                cell: {
                  userEnteredFormat: {
                    backgroundColor: { red: 0.118, green: 0.227, blue: 0.204 },
                    textFormat: { bold: true, fontSize: 11, foregroundColor: { red: 1, green: 1, blue: 1 } },
                  },
                },
                fields: 'userEnteredFormat(backgroundColor,textFormat)',
              },
            },
            {
              repeatCell: {
                range: { sheetId: summarySheetId, startRowIndex: 11, endRowIndex: 12, startColumnIndex: 0, endColumnIndex: 11 },
                cell: {
                  userEnteredFormat: {
                    backgroundColor: { red: 0.945, green: 0.937, blue: 0.914 },
                    textFormat: { bold: true },
                  },
                },
                fields: 'userEnteredFormat(backgroundColor,textFormat)',
              },
            },
          );
        }

        for (const tab of requiredTabs) {
          const sid = sheetIdByTitle.get(tab.title);
          if (sid !== undefined) {
            formatRequests.push({
              autoResizeDimensions: {
                dimensions: { sheetId: sid, dimension: 'COLUMNS', startIndex: 0, endIndex: 13 },
              },
            });
          }
        }

        if (formatRequests.length > 0) {
          await googleFetch(`${SHEETS_API}/${spreadsheetId}:batchUpdate`, token, {
            method: 'POST',
            body: JSON.stringify({ requests: formatRequests }),
          }).catch(() => {});
        }
      }
    } catch {
      // Non-fatal styling error
    }

    const totalRows = requiredTabs.reduce((acc, t) => acc + t.values.length, 0);

    await authFetch('/api/sheets/sync-log', {
      method: 'POST',
      body: JSON.stringify({
        activityId: options?.activityId ?? null,
        spreadsheetId,
        worksheetName: worksheetLabel,
        syncScope: scope,
        status: 'success',
        rowsSynced: totalRows,
      }),
    });

    return {
      spreadsheetId,
      spreadsheetUrl: meta.spreadsheetUrl,
      syncedWorksheets: requiredTabs.map((t) => t.title),
      rowsSynced: totalRows,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Gagal sinkronisasi Google Sheets';
    await authFetch('/api/sheets/sync-log', {
      method: 'POST',
      body: JSON.stringify({
        activityId: options?.activityId ?? null,
        spreadsheetId,
        worksheetName: worksheetLabel,
        syncScope: scope,
        status: 'failed',
        rowsSynced: 0,
        errorMessage: message.slice(0, 480),
      }),
    }).catch(() => {});
    throw error;
  }
}
