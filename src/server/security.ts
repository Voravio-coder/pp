import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';
import multer from 'multer';

// Session signing key: read from SESSION_SECRET, or derive consistently from DATABASE_URL across serverless containers, with ephemeral fallback
const EPHEMERAL_FALLBACK_KEY = crypto.randomBytes(32).toString('hex');
let derivedDatabaseSessionKey: string | null = null;
function getSessionSecret(): string {
  if (process.env['SESSION_SECRET']) {
    return process.env['SESSION_SECRET'];
  }
  const dbUrl = process.env['DATABASE_URL'] || process.env['POSTGRES_URL'] || process.env['SUPABASE_DB_URL'];
  if (dbUrl) {
    if (!derivedDatabaseSessionKey) {
      derivedDatabaseSessionKey = crypto.createHash('sha256').update(`kr-session:${dbUrl}`).digest('hex');
    }
    return derivedDatabaseSessionKey;
  }
  return EPHEMERAL_FALLBACK_KEY;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export interface LocalSessionPayload {
  uid: string;
  userId: number;
  email: string;
  exp: number;
}

export function signLocalSessionToken(payload: Omit<LocalSessionPayload, 'exp'>, ttlSeconds = 60 * 60 * 12): string {
  const fullPayload: LocalSessionPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(encoded).digest('base64url');
  return `st.${encoded}.${sig}`;
}

export function verifyLocalSessionToken(token: string): LocalSessionPayload | null {
  if (!token.startsWith('st.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [, encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expectedSig = crypto.createHmac('sha256', getSessionSecret()).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as LocalSessionPayload;
    if (!parsed.uid || !parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function hashResetToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function sanitizeSafeUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/api/files/') || trimmed.startsWith('/src/assets/')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function getClientIp(req: Request): string {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.length > 0) {
    return xff.split(',')[0].trim();
  }
  return req.ip || 'unknown';
}

// Sliding-window in-memory rate limiter
export function createRateLimiter(options: { windowMs: number; maxRequests: number; message: string }) {
  const hits = new Map<string, number[]>();

  return (req: Request, res: Response, next: NextFunction): void => {
    const key = `${getClientIp(req)}:${req.baseUrl}`;
    const now = Date.now();
    const cutoff = now - options.windowMs;
    const recent = (hits.get(key) ?? []).filter((ts) => ts > cutoff);

    if (recent.length >= options.maxRequests) {
      res.status(429).json({ error: options.message });
      return;
    }

    recent.push(now);
    hits.set(key, recent);
    if (hits.size > 5000) {
      hits.clear();
    }
    next();
  };
}

export function securityHeadersMiddleware(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
}

// Confined secure upload directory (falls back to OS temp dir on read-only serverless hosts)
const defaultUploadDir = path.resolve(process.cwd(), 'uploads');
let resolvedUploadDir = process.env['VERCEL'] ? path.join(os.tmpdir(), 'uploads') : defaultUploadDir;
try {
  if (!fs.existsSync(resolvedUploadDir)) {
    fs.mkdirSync(resolvedUploadDir, { recursive: true });
  }
} catch {
  resolvedUploadDir = path.join(os.tmpdir(), 'uploads');
  if (!fs.existsSync(resolvedUploadDir)) {
    fs.mkdirSync(resolvedUploadDir, { recursive: true });
  }
}
export const UPLOAD_DIR = resolvedUploadDir;

const ALLOWED_MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'application/pdf': '.pdf',
  'video/mp4': '.mp4',
  'video/webm': '.webm',
  'video/quicktime': '.mov',
  'video/x-matroska': '.mkv',
  'video/ogg': '.ogv',
};

const ALLOWED_EXT_FALLBACK = new Set(['.jpg', '.jpeg', '.png', '.webp', '.pdf', '.mp4', '.webm', '.mov', '.mkv', '.ogv']);

function resolveUploadExtension(file: Express.Multer.File): string | null {
  const mime = (file.mimetype || '').toLowerCase().split(';')[0].trim();
  if (ALLOWED_MIME_TO_EXT[mime]) {
    return ALLOWED_MIME_TO_EXT[mime];
  }
  const rawExt = path.extname(file.originalname || '').toLowerCase();
  if (ALLOWED_EXT_FALLBACK.has(rawExt)) {
    return rawExt === '.jpeg' ? '.jpg' : rawExt;
  }
  return null;
}

export const uploadMiddleware = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => {
      cb(null, UPLOAD_DIR);
    },
    filename: (_req, file, cb) => {
      const ext = resolveUploadExtension(file);
      if (!ext) {
        cb(new Error('Tipe file tidak diizinkan. Gunakan foto (JPG/PNG/WebP), video (MP4/WebM/MOV), atau PDF.'), '');
        return;
      }
      cb(null, `${crypto.randomUUID()}${ext}`);
    },
  }),
  limits: {
    fileSize: 50 * 1024 * 1024, // 50 MB max (supports documentation video)
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    if (!resolveUploadExtension(file)) {
      cb(new Error('Tipe file tidak diizinkan. Gunakan foto (JPG/PNG/WebP), video (MP4/WebM/MOV), atau PDF.'));
      return;
    }
    cb(null, true);
  },
});

export function resolveSafeUploadPath(filename: string): string | null {
  if (!/^[a-zA-Z0-9-]+\.(jpg|png|webp|pdf|mp4|webm|mov|mkv|ogv)$/.test(filename)) {
    return null;
  }
  const resolved = path.resolve(UPLOAD_DIR, filename);
  if (!resolved.startsWith(UPLOAD_DIR + path.sep)) {
    return null;
  }
  return resolved;
}

export function parseCookieValue(cookieHeader: string | undefined, name: string): string | null {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return null;
}

export function setAuthCookie(res: Response, token: string): void {
  res.cookie('st_session', token, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    partitioned: true,
    maxAge: 12 * 60 * 60 * 1000,
    path: '/',
  });
}

export function clearAuthCookie(res: Response): void {
  res.clearCookie('st_session', {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    partitioned: true,
    path: '/',
  });
}
