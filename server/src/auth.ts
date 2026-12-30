import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { Db } from './db.js';

export const SESSION_COOKIE = 'solar_admin_session';
const SESSION_DAYS = 7;

declare global {
  namespace Express {
    interface Request {
      admin?: { username: string; tokenHash: string };
    }
  }
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const key = scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${key}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [scheme, salt, keyHex] = stored.split('$');
  if (scheme !== 'scrypt' || !salt || !keyHex) return false;
  const expected = Buffer.from(keyHex, 'hex');
  const actual = scryptSync(password, salt, expected.length);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function cookieOptions(req: Request) {
  const secure = req.secure || req.headers['x-forwarded-proto'] === 'https' || process.env.NODE_ENV === 'production';
  return {
    httpOnly: true,
    secure,
    sameSite: 'strict' as const,
    path: '/',
    maxAge: SESSION_DAYS * 24 * 60 * 60 * 1000,
  };
}

export async function createSession(db: Db, username: string, res: Response, req: Request): Promise<void> {
  const token = randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  await db.query(
    'INSERT INTO sessions (token_hash, username, expires_at) VALUES ($1, $2, $3)',
    [hashToken(token), username, expiresAt.toISOString()],
  );
  res.cookie(SESSION_COOKIE, token, cookieOptions(req));
}

export async function destroySession(db: Db, req: Request, res: Response): Promise<void> {
  const token = req.cookies?.[SESSION_COOKIE];
  if (token) {
    await db.query('DELETE FROM sessions WHERE token_hash = $1', [hashToken(token)]);
  }
  res.clearCookie(SESSION_COOKIE, { path: '/' });
}

export function requireAuth(db: Db) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const token = req.cookies?.[SESSION_COOKIE];
      if (typeof token !== 'string' || token.length < 32) {
        res.status(401).json({ error: 'Vui lòng đăng nhập' });
        return;
      }
      const tokenHash = hashToken(token);
      const result = await db.query<{ username: string }>(
        'SELECT username FROM sessions WHERE token_hash = $1 AND expires_at > now()',
        [tokenHash],
      );
      if (result.rows.length === 0) {
        res.status(401).json({ error: 'Phiên đăng nhập đã hết hạn' });
        return;
      }
      req.admin = { username: result.rows[0].username, tokenHash };
      next();
    } catch (err) {
      next(err);
    }
  };
}

/** Giới hạn số lần thử đăng nhập sai theo IP (trong bộ nhớ). */
export function loginRateLimiter(maxAttempts = 8, windowMs = 15 * 60 * 1000) {
  const attempts = new Map<string, { count: number; resetAt: number }>();
  return (req: Request, res: Response, next: NextFunction): void => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const entry = attempts.get(ip);
    if (!entry || entry.resetAt <= now) {
      attempts.set(ip, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    if (entry.count >= maxAttempts) {
      const minutes = Math.ceil((entry.resetAt - now) / 60000);
      res.status(429).json({ error: `Thử đăng nhập quá nhiều lần. Vui lòng thử lại sau ${minutes} phút.` });
      return;
    }
    entry.count += 1;
    next();
  };
}

export async function logAction(
  db: Db,
  actor: string,
  action: string,
  entityType: string,
  entityId?: number | null,
  beforeData?: unknown,
  afterData?: unknown,
): Promise<void> {
  await db.query(
    `INSERT INTO activity_logs (actor, action, entity_type, entity_id, before_data, after_data)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb)`,
    [actor, action, entityType, entityId ?? null, beforeData ? JSON.stringify(beforeData) : null, afterData ? JSON.stringify(afterData) : null],
  );
}
