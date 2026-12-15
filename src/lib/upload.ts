import { authFetch } from './api';

export interface UploadedFileResponse {
  url: string;
  filename: string;
  mimetype: string;
  size: number;
}

const MAX_DIMENSION = 1920;
const AUTO_COMPRESS_THRESHOLD_BYTES = 900 * 1024;
const MAX_VERCEL_SAFE_BYTES = 4 * 1024 * 1024;

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Gagal membaca gambar.'));
    };
    img.src = objectUrl;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, mimeType: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

/**
 * Resizes/compresses large photos before uploading so mobile camera shots stay fast
 * and remain safely under serverless request body limits.
 */
export async function prepareImageForUpload(file: File): Promise<File> {
  if (!file.type.startsWith('image/')) {
    return file;
  }
  if (file.size <= AUTO_COMPRESS_THRESHOLD_BYTES) {
    return file;
  }

  try {
    const img = await loadImageElement(file);
    const scale = Math.min(1, MAX_DIMENSION / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const width = Math.max(1, Math.round((img.naturalWidth || MAX_DIMENSION) * scale));
    const height = Math.max(1, Math.round((img.naturalHeight || MAX_DIMENSION) * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;

    ctx.drawImage(img, 0, 0, width, height);

    let blob = await canvasToBlob(canvas, 'image/jpeg', 0.82);
    if (blob && blob.size > 2.2 * 1024 * 1024) {
      const smallerBlob = await canvasToBlob(canvas, 'image/jpeg', 0.68);
      if (smallerBlob) blob = smallerBlob;
    }

    if (!blob || blob.size >= file.size) {
      return file;
    }

    const baseName = file.name.replace(/\.[^.]+$/, '') || 'foto';
    return new File([blob], `${baseName}.jpg`, {
      type: 'image/jpeg',
      lastModified: Date.now(),
    });
  } catch {
    return file;
  }
}

export async function uploadFileToServer(rawFile: File): Promise<UploadedFileResponse> {
  const fileToUpload = await prepareImageForUpload(rawFile);

  if (fileToUpload.size > MAX_VERCEL_SAFE_BYTES && !fileToUpload.type.startsWith('video/')) {
    throw new Error('Ukuran file setelah kompresi masih melebihi 4 MB. Gunakan foto atau PDF yang lebih kecil.');
  }

  const formData = new FormData();
  formData.append('file', fileToUpload);

  const res = await authFetch('/api/upload', {
    method: 'POST',
    body: formData,
  });

  if (res.status === 413) {
    throw new Error('Ukuran berkas melebihi batas server (maksimal ~4 MB per unggahan).');
  }

  const data = (await res.json()) as Partial<UploadedFileResponse> & { error?: string };
  if (!res.ok || !data.url) {
    throw new Error(data.error || 'Gagal mengunggah berkas.');
  }

  return {
    url: data.url,
    filename: data.filename || fileToUpload.name,
    mimetype: data.mimetype || fileToUpload.type,
    size: data.size || fileToUpload.size,
  };
}
