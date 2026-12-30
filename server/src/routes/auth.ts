import { Router } from 'express';
import { z } from 'zod';
import type { Db } from '../db.js';
import {
  createSession,
  destroySession,
  hashPassword,
  logAction,
  loginRateLimiter,
  requireAuth,
  verifyPassword,
} from '../auth.js';
import { changePasswordSchema, loginSchema } from '../lib/validation.js';

export function authRouter(db: Db): Router {
  const router = Router();

  router.get('/config', (_req, res) => {
    res.json({
      latitude: Number(process.env.APP_LATITUDE ?? 10.8231),
      longitude: Number(process.env.APP_LONGITUDE ?? 106.6297),
      timezone: process.env.APP_TIMEZONE ?? 'Asia/Ho_Chi_Minh',
    });
  });

  router.post('/login', loginRateLimiter(), async (req, res, next) => {
    try {
      const parsed = loginSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Tài khoản hoặc mật khẩu không được để trống' });
        return;
      }
      const { username, password } = parsed.data;
      const result = await db.query<{ username: string; password_hash: string }>(
        'SELECT username, password_hash FROM admin_account WHERE id = 1',
      );
      const account = result.rows[0];
      if (!account || account.username !== username || !verifyPassword(password, account.password_hash)) {
        res.status(401).json({ error: 'Tài khoản hoặc mật khẩu không đúng' });
        return;
      }
      await createSession(db, username, res, req);
      await logAction(db, username, 'LOGIN', 'admin');
      res.json({ username });
    } catch (err) {
      next(err);
    }
  });

  router.get('/me', requireAuth(db), (req, res) => {
    res.json({ username: req.admin!.username });
  });

  router.post('/logout', requireAuth(db), async (req, res, next) => {
    try {
      await destroySession(db, req, res);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.post('/password', requireAuth(db), async (req, res, next) => {
    try {
      const parsed = changePasswordSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Mật khẩu mới phải có ít nhất 6 ký tự' });
        return;
      }
      const { currentPassword, newPassword } = parsed.data;
      const result = await db.query<{ password_hash: string }>('SELECT password_hash FROM admin_account WHERE id = 1');
      if (!result.rows[0] || !verifyPassword(currentPassword, result.rows[0].password_hash)) {
        res.status(400).json({ error: 'Mật khẩu hiện tại không đúng' });
        return;
      }
      await db.query('UPDATE admin_account SET password_hash = $1, updated_at = now() WHERE id = 1', [
        hashPassword(newPassword),
      ]);
      await db.query('DELETE FROM sessions WHERE username = $1', [req.admin!.username]);
      res.clearCookie('solar_admin_session', { path: '/' });
      await logAction(db, req.admin!.username, 'CHANGE_PASSWORD', 'admin');
      res.json({ ok: true, message: 'Đã đổi mật khẩu. Vui lòng đăng nhập lại.' });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

export async function bootstrapAdmin(db: Db): Promise<{ username: string; defaultPassword?: string }> {
  const envUsername = process.env.ADMIN_USERNAME || 'admin';
  const envHash = process.env.ADMIN_PASSWORD_HASH;
  const existing = await db.query<{ username: string; password_hash: string }>(
    'SELECT username, password_hash FROM admin_account WHERE id = 1',
  );

  if (envHash) {
    await db.query(
      `INSERT INTO admin_account (id, username, password_hash) VALUES (1, $1, $2)
       ON CONFLICT (id) DO UPDATE SET username = EXCLUDED.username, password_hash = EXCLUDED.password_hash, updated_at = now()`,
      [envUsername, envHash],
    );
    return { username: envUsername };
  }

  if (existing.rows.length > 0) {
    return { username: existing.rows[0].username };
  }

  const defaultPassword = 'admin1234';
  await db.query('INSERT INTO admin_account (id, username, password_hash) VALUES (1, $1, $2)', [
    envUsername,
    hashPassword(defaultPassword),
  ]);
  return { username: envUsername, defaultPassword };
}

export function validateEnvPasswordHash(value?: string): void {
  if (value && !/^scrypt\$[0-9a-f]+\$[0-9a-f]+$/.test(value)) {
    throw new Error('ADMIN_PASSWORD_HASH không đúng định dạng. Tạo bằng: npm run hash-password -- "mat_khau"');
  }
}
