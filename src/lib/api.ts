// In-memory only session token cache (never persisted to localStorage/sessionStorage)
let memorySessionToken: string | null = null;

export function setMemorySessionToken(token: string | null) {
  memorySessionToken = token;
}

export function getMemorySessionToken(): string | null {
  return memorySessionToken;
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

  const response = await fetch(input, { ...init, headers, credentials: 'include' });

  response.json = async () => {
    const text = await response.text();
    if (!text) return {};
    try {
      return JSON.parse(text);
    } catch {
      if (!response.ok) {
        return {
          error: `Endpoint ${input} tidak merespons JSON (HTTP ${response.status}). Pastikan server backend berjalan.`,
        };
      }
      throw new Error(
        `Respons ${input} bukan JSON yang valid (HTTP ${response.status}). Pastikan server backend berjalan.`,
      );
    }
  };

  return response;
}
