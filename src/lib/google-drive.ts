import { clearGoogleAccessToken, getGoogleAccessToken } from './firebase';

const DRIVE_FILES_API = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3/files';
const ROOT_FOLDER_NAME = 'Kumpulan Remaja RT 11 RW 12 — Dokumentasi';

interface DriveFileMeta {
  id: string;
  name: string;
  mimeType: string;
  webViewLink?: string;
  webContentLink?: string;
  thumbnailLink?: string;
  trashed?: boolean;
}

async function driveJsonFetch(url: string, accessToken: string, init: RequestInit = {}) {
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

function escapeDriveQuery(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

export async function ensureRootDocumentationFolder(accessToken?: string): Promise<{
  folderId: string;
  folderUrl: string;
}> {
  const token = accessToken || getGoogleAccessToken();
  if (!token) throw new Error('GOOGLE_NOT_CONNECTED');

  const q = encodeURIComponent(
    `name = '${escapeDriveQuery(ROOT_FOLDER_NAME)}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`,
  );
  const searchRes = await driveJsonFetch(
    `${DRIVE_FILES_API}?q=${q}&fields=files(id,name,webViewLink)&pageSize=5`,
    token,
  );
  if (searchRes.ok) {
    const data = (await searchRes.json()) as { files?: DriveFileMeta[] };
    const found = data.files?.[0];
    if (found?.id) {
      return {
        folderId: found.id,
        folderUrl: found.webViewLink || `https://drive.google.com/drive/folders/${found.id}`,
      };
    }
  }

  const createRes = await driveJsonFetch(
    `${DRIVE_FILES_API}?fields=id,name,webViewLink`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        name: ROOT_FOLDER_NAME,
        mimeType: 'application/vnd.google-apps.folder',
      }),
    },
  );
  if (!createRes.ok) {
    const errText = await createRes.text();
    throw new Error(`Gagal membuat folder utama Google Drive: ${errText}`);
  }
  const created = (await createRes.json()) as DriveFileMeta;
  return {
    folderId: created.id,
    folderUrl: created.webViewLink || `https://drive.google.com/drive/folders/${created.id}`,
  };
}

export async function ensureAgendaDriveFolder(
  agendaTitle: string,
  existingFolderId?: string | null,
  accessToken?: string,
): Promise<{ folderId: string; folderUrl: string }> {
  const token = accessToken || getGoogleAccessToken();
  if (!token) throw new Error('GOOGLE_NOT_CONNECTED');

  if (existingFolderId) {
    const check = await driveJsonFetch(
      `${DRIVE_FILES_API}/${existingFolderId}?fields=id,name,webViewLink,trashed`,
      token,
    );
    if (check.ok) {
      const meta = (await check.json()) as DriveFileMeta;
      if (!meta.trashed) {
        return {
          folderId: meta.id,
          folderUrl: meta.webViewLink || `https://drive.google.com/drive/folders/${meta.id}`,
        };
      }
    }
  }

  const root = await ensureRootDocumentationFolder(token);
  const cleanTitle = (agendaTitle || 'Dokumentasi Agenda').replace(/[\\/:*?"<>|]/g, ' ').trim().slice(0, 120);

  const q = encodeURIComponent(
    `name = '${escapeDriveQuery(cleanTitle)}' and '${root.folderId}' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false`,
  );
  const searchRes = await driveJsonFetch(
    `${DRIVE_FILES_API}?q=${q}&fields=files(id,name,webViewLink)&pageSize=5`,
    token,
  );
  if (searchRes.ok) {
    const data = (await searchRes.json()) as { files?: DriveFileMeta[] };
    const found = data.files?.[0];
    if (found?.id) {
      return {
        folderId: found.id,
        folderUrl: found.webViewLink || `https://drive.google.com/drive/folders/${found.id}`,
      };
    }
  }

  const createRes = await driveJsonFetch(
    `${DRIVE_FILES_API}?fields=id,name,webViewLink`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        name: cleanTitle,
        mimeType: 'application/vnd.google-apps.folder',
        parents: [root.folderId],
      }),
    },
  );
  if (!createRes.ok) {
    const errText = await createRes.text();
    throw new Error(`Gagal membuat folder agenda di Google Drive: ${errText}`);
  }
  const created = (await createRes.json()) as DriveFileMeta;
  return {
    folderId: created.id,
    folderUrl: created.webViewLink || `https://drive.google.com/drive/folders/${created.id}`,
  };
}

export interface DriveMediaUploadResult {
  driveFileId: string;
  mediaType: 'image' | 'video';
  mimeType: string;
  imageUrl: string;
  thumbnailUrl: string | null;
  webViewLink: string;
}

export async function uploadMediaToDrive(params: {
  file: File;
  folderId: string;
  accessToken?: string;
  onProgress?: (percent: number) => void;
}): Promise<DriveMediaUploadResult> {
  const token = params.accessToken || getGoogleAccessToken();
  if (!token) throw new Error('GOOGLE_NOT_CONNECTED');

  const { file, folderId, onProgress } = params;
  const mimeType = file.type || 'application/octet-stream';
  const mediaType: 'image' | 'video' = mimeType.startsWith('video/') ? 'video' : 'image';

  // Step 1: Initiate resumable upload session (supports large videos and photos cleanly with progress)
  const initRes = await fetch(
    `${DRIVE_UPLOAD_API}?uploadType=resumable&fields=id,name,mimeType,webViewLink,webContentLink,thumbnailLink`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': mimeType,
        'X-Upload-Content-Length': String(file.size),
      },
      body: JSON.stringify({
        name: file.name,
        parents: [folderId],
      }),
    },
  );

  if (initRes.status === 401) {
    clearGoogleAccessToken();
    throw new Error('GOOGLE_TOKEN_EXPIRED');
  }
  if (!initRes.ok) {
    const errText = await initRes.text();
    throw new Error(`Gagal memulai unggahan ke Google Drive: ${errText}`);
  }

  const uploadUrl = initRes.headers.get('Location');
  if (!uploadUrl) {
    throw new Error('URL unggahan resumable Google Drive tidak ditemukan.');
  }

  // Step 2: Upload binary via XHR so we get real-time percentage progress
  const uploadedMeta = await new Promise<DriveFileMeta>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', uploadUrl, true);
    xhr.setRequestHeader('Content-Type', mimeType);

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && onProgress) {
        onProgress(Math.min(99, Math.round((ev.loaded / ev.total) * 100)));
      }
    };

    xhr.onload = () => {
      if (xhr.status === 401) {
        clearGoogleAccessToken();
        reject(new Error('GOOGLE_TOKEN_EXPIRED'));
        return;
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          resolve(JSON.parse(xhr.responseText) as DriveFileMeta);
        } catch {
          reject(new Error('Respons Google Drive tidak valid.'));
        }
      } else {
        reject(new Error(`Unggahan Google Drive gagal (HTTP ${xhr.status}).`));
      }
    };

    xhr.onerror = () => reject(new Error('Koneksi terputus saat mengunggah ke Google Drive.'));
    xhr.send(file);
  });

  if (onProgress) onProgress(100);

  // Step 3: Grant anyone-with-link reader permission so visitors/members can stream photos & videos in-app
  await driveJsonFetch(`${DRIVE_FILES_API}/${uploadedMeta.id}/permissions`, token, {
    method: 'POST',
    body: JSON.stringify({
      role: 'reader',
      type: 'anyone',
    }),
  }).catch(() => {});

  const imageUrl =
    mediaType === 'image'
      ? `https://drive.google.com/thumbnail?id=${uploadedMeta.id}&sz=w1600`
      : `https://drive.google.com/uc?export=download&id=${uploadedMeta.id}`;

  const thumbnailUrl =
    uploadedMeta.thumbnailLink ||
    (mediaType === 'image'
      ? `https://drive.google.com/thumbnail?id=${uploadedMeta.id}&sz=w800`
      : `https://drive.google.com/thumbnail?id=${uploadedMeta.id}&sz=w800`);

  return {
    driveFileId: uploadedMeta.id,
    mediaType,
    mimeType,
    imageUrl,
    thumbnailUrl,
    webViewLink: uploadedMeta.webViewLink || `https://drive.google.com/file/d/${uploadedMeta.id}/view`,
  };
}

export async function deleteDriveFile(driveFileId: string, accessToken?: string): Promise<void> {
  const token = accessToken || getGoogleAccessToken();
  if (!token || !driveFileId) return;
  await driveJsonFetch(`${DRIVE_FILES_API}/${driveFileId}`, token, {
    method: 'DELETE',
  }).catch(() => {});
}

export async function fetchDriveMediaBlobUrl(driveFileId: string, accessToken?: string): Promise<string | null> {
  const token = accessToken || getGoogleAccessToken();
  if (!token || !driveFileId) return null;
  const res = await fetch(`${DRIVE_FILES_API}/${driveFileId}?alt=media`, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
  if (res.status === 401) {
    clearGoogleAccessToken();
    return null;
  }
  if (!res.ok) return null;
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}

export function getDrivePreviewUrl(driveFileId: string): string {
  return `https://drive.google.com/file/d/${driveFileId}/preview`;
}
