export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/drive.file',
] as const;

const GOOGLE_CLIENT_ID = (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim() || '';
export const isGoogleOAuthConfigured = Boolean(GOOGLE_CLIENT_ID);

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

interface GoogleTokenResponse {
  access_token?: string;
  error?: string;
  error_description?: string;
}

interface GoogleTokenClient {
  requestAccessToken: (overrideConfig?: { prompt?: string }) => void;
}

interface GoogleGsiWindow extends Window {
  google?: {
    accounts?: {
      oauth2?: {
        initTokenClient: (config: {
          client_id: string;
          scope: string;
          callback: (response: GoogleTokenResponse) => void;
          error_callback?: (error: { type?: string; message?: string }) => void;
        }) => GoogleTokenClient;
      };
    };
  };
}

let gsiScriptPromise: Promise<void> | null = null;

function loadGoogleIdentityScript(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Google OAuth hanya tersedia di browser.'));
  }
  const win = window as GoogleGsiWindow;
  if (win.google?.accounts?.oauth2) {
    return Promise.resolve();
  }
  if (!gsiScriptPromise) {
    gsiScriptPromise = new Promise<void>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.defer = true;
      script.onload = () => resolve();
      script.onerror = () => {
        gsiScriptPromise = null;
        reject(new Error('Gagal memuat Google Identity Services.'));
      };
      document.head.appendChild(script);
    });
  }
  return gsiScriptPromise;
}

async function requestGoogleAccessToken(scopes: readonly string[], prompt = 'consent'): Promise<string> {
  if (!GOOGLE_CLIENT_ID) {
    throw new Error('VITE_GOOGLE_CLIENT_ID belum dikonfigurasi pada environment.');
  }
  await loadGoogleIdentityScript();
  const win = window as GoogleGsiWindow;
  const oauth2 = win.google?.accounts?.oauth2;
  if (!oauth2) {
    throw new Error('Google OAuth client tidak tersedia di browser.');
  }

  return new Promise<string>((resolve, reject) => {
    const client = oauth2.initTokenClient({
      client_id: GOOGLE_CLIENT_ID,
      scope: scopes.join(' '),
      callback: (response) => {
        if (response.error || !response.access_token) {
          reject(new Error(response.error_description || response.error || 'Izin akses Google dibatalkan.'));
          return;
        }
        cachedGoogleAccessToken = response.access_token;
        resolve(response.access_token);
      },
      error_callback: (err) => {
        reject(new Error(err.message || 'Gagal membuka jendela izin Google.'));
      },
    });
    client.requestAccessToken({ prompt });
  });
}

export async function connectGoogleSheetsAccess(): Promise<string> {
  return requestGoogleAccessToken(WORKSPACE_SCOPES, 'consent');
}

export const connectGoogleWorkspaceAccess = connectGoogleSheetsAccess;

export async function signInWithGoogleOAuth(): Promise<string> {
  return requestGoogleAccessToken(
    ['openid', 'email', 'profile', ...WORKSPACE_SCOPES],
    'select_account',
  );
}

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);

  if (memorySessionToken) {
    headers.set('Authorization', `Bearer ${memorySessionToken}`);
  }

  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  headers.set('X-Requested-With', 'KumpulanRemaja');

  return fetch(input, { ...init, headers, credentials: 'include' });
}
