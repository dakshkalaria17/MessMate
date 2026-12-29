import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { getStoredAdminPinHash, setStoredAdminPinHash } from './store.ts';
import type { AdminAuthStatus } from '../shared/types.ts';

const COOKIE_NAME = 'messmate_admin';
const SESSION_TTL_MS = 8 * 60 * 60 * 1000; // 8 hours
const SESSION_SECRET =
  process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

// Simple in-memory rate limiter for PIN login attempts
const loginAttempts = new Map<string, { count: number; resetAt: number }>();
const MAX_LOGIN_ATTEMPTS = 12;
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;

function getEnvPin(): string {
  return (process.env.ADMIN_PIN || '').trim();
}

export function isEnvPinConfigured(): boolean {
  return getEnvPin().length > 0;
}

export function requiresInitialPinSetup(): boolean {
  return !isEnvPinConfigured() && getStoredAdminPinHash() === null;
}

export function setupInitialPin(pin: string): { ok: true } | { ok: false; error: string } {
  if (isEnvPinConfigured()) {
    return { ok: false, error: 'ADMIN_PIN is already configured via server environment.' };
  }
  if (getStoredAdminPinHash() !== null) {
    return { ok: false, error: 'Kitchen Admin PIN has already been set up.' };
  }
  const trimmed = pin.trim();
  if (trimmed.length < 4 || trimmed.length > 12) {
    return { ok: false, error: 'PIN must be between 4 and 12 characters.' };
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(trimmed, salt, 64).toString('hex');
  const saved = setStoredAdminPinHash(salt, hash);
  if (!saved) {
    return { ok: false, error: 'Kitchen Admin PIN has already been configured.' };
  }
  return { ok: true };
}

function timingSafeCompareStrings(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

export function verifyPin(candidate: string): boolean {
  const trimmed = candidate.trim();
  if (!trimmed) return false;

  const envPin = getEnvPin();
  if (envPin.length > 0) {
    return timingSafeCompareStrings(trimmed, envPin);
  }

  const stored = getStoredAdminPinHash();
  if (!stored) return false;

  const derived = crypto.scryptSync(trimmed, stored.salt, 64);
  const expected = Buffer.from(stored.hash, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function checkLoginRateLimit(ip: string): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || entry.resetAt <= now) {
    loginAttempts.set(ip, { count: 0, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return { allowed: true, retryAfterSec: 0 };
  }
  if (entry.count >= MAX_LOGIN_ATTEMPTS) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
    };
  }
  return { allowed: true, retryAfterSec: 0 };
}

export function recordFailedLogin(ip: string): void {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || entry.resetAt <= now) {
    loginAttempts.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

export function clearLoginRateLimit(ip: string): void {
  loginAttempts.delete(ip);
}

function signSessionPayload(payloadB64: string): string {
  return crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payloadB64)
    .digest('base64url');
}

function createSessionToken(): string {
  const payload = {
    role: 'kitchen_admin',
    iat: Date.now(),
    exp: Date.now() + SESSION_TTL_MS,
    nonce: crypto.randomBytes(12).toString('hex'),
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = signSessionPayload(payloadB64);
  return `${payloadB64}.${sig}`;
}

function verifySessionToken(token: string | undefined): boolean {
  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payloadB64, sig] = parts;
  if (!payloadB64 || !sig) return false;

  const expectedSig = signSessionPayload(payloadB64);
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return false;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return false;

  try {
    const parsed = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8')
    ) as { role?: string; exp?: number };
    if (parsed.role !== 'kitchen_admin') return false;
    if (typeof parsed.exp !== 'number' || parsed.exp < Date.now()) return false;
    return true;
  } catch {
    return false;
  }
}

function parseCookieHeader(header: string | undefined): Record<string, string> {
  const map: Record<string, string> = {};
  if (!header) return map;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      map[key] = decodeURIComponent(val);
    }
  }
  return map;
}

export function isRequestAuthenticated(req: Request): boolean {
  const cookies = parseCookieHeader(req.headers.cookie);
  return verifySessionToken(cookies[COOKIE_NAME]);
}

export function setAdminSessionCookie(res: Response): void {
  const token = createSessionToken();
  const maxAgeSec = Math.floor(SESSION_TTL_MS / 1000);
  // Emit HttpOnly; Secure; SameSite=None; Partitioned for iframe + HTTPS compatibility
  const cookieValue = `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=${maxAgeSec}`;
  res.setHeader('Set-Cookie', cookieValue);
}

export function clearAdminSessionCookie(res: Response): void {
  const cookieValue = `${COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=0`;
  res.setHeader('Set-Cookie', cookieValue);
}

export function getAuthStatus(req: Request): AdminAuthStatus {
  return {
    authenticated: isRequestAuthenticated(req),
    requiresSetup: requiresInitialPinSetup(),
    usingEnvPin: isEnvPinConfigured(),
  };
}

/**
 * Verifies same-origin or custom header on state-changing requests to mitigate CSRF.
 */
export function verifyCsrfProtection(req: Request): boolean {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    return true;
  }
  const requestedWith = req.headers['x-requested-with'];
  if (requestedWith === 'MessMate') {
    return true;
  }
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] || req.headers.host || '').toString().split(',')[0].trim();
  if (origin && host) {
    try {
      const parsedOrigin = new URL(origin);
      if (parsedOrigin.host === host) {
        return true;
      }
    } catch {
      return false;
    }
  }
  return false;
}

export function requireAdminAuth(req: Request, res: Response, next: NextFunction): void {
  if (!isRequestAuthenticated(req)) {
    res.status(401).json({
      error: 'Admin session required. Please unlock with your Kitchen Admin PIN.',
    });
    return;
  }
  if (!verifyCsrfProtection(req)) {
    res.status(403).json({
      error: 'Request rejected by origin/CSRF verification.',
    });
    return;
  }
  next();
}
