export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/drive.file',
] as const;

// In-memory only caches (never persisted to localStorage/sessionStorage)
let cachedGoogleAccessToken: string | null = null;
let memorySessionToken: string | null = null;

export function getGoogleAccessToken(): string | null {
  return cachedGoogleAccessToken;
}

export function clearGoogleAccessToken(): void {
  cachedGoogleAccessToken = null;
}

export function setMemorySessionToken(token: string | null) {
  memorySessionToken = token;
}

export function getMemorySessionToken(): string | null {
  return memorySessionToken;
}

export async function connectGoogleSheetsAccess(): Promise<string> {
  throw new Error(
    'Integrasi Google OAuth tidak aktif. Gunakan ekspor PDF/Excel atau unggahan file langsung di aplikasi.',
  );
}

export const connectGoogleWorkspaceAccess = connectGoogleSheetsAccess;

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);

  if (memorySessionToken) {
    headers.set('Authorization', `Bearer ${memorySessionToken}`);
  }

  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  headers.set('X-Requested-With', 'KumpulanRemaja');

  const response = await fetch(input, { ...init, headers, credentials: 'include' });

  response.json = async () => {
    const text = await response.text();
    if (!text) return {};
    try {
      return JSON.parse(text);
    } catch {
      if (!response.ok) {
        return {
          error: `Server API tidak merespons JSON (HTTP ${response.status}). Pastikan server backend Node.js sedang berjalan.`,
        };
      }
      throw new Error(
        `Respons server bukan JSON yang valid (HTTP ${response.status}). Pastikan server backend Node.js sedang berjalan.`,
      );
    }
  };

  return response;
}
