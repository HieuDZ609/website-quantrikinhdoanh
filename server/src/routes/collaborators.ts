import { Router } from 'express';
import type { Db } from '../db.js';
import { logAction } from '../auth.js';
import { nextCode, num } from '../lib/helpers.js';
import { collaboratorSchema } from '../lib/validation.js';

function isUniqueError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && 'code' in err && (err as { code?: string }).code === '23505';
}

function mapRow(row: Record<string, unknown>) {
  return {
    ...row,
    id: Number(row.id),
    commission_rate: num(row.commission_rate),
    order_count: row.order_count !== undefined ? Number(row.order_count) : undefined,
    total_revenue: row.total_revenue !== undefined ? num(row.total_revenue) : undefined,
  };
}

export function collaboratorsRouter(db: Db): Router {
  const router = Router();

  router.get('/', async (_req, res, next) => {
    try {
      const result = await db.query(
        `SELECT c.*,
                (SELECT count(*)::int FROM orders o WHERE o.collaborator_id = c.id AND o.deleted_at IS NULL) AS order_count,
                (SELECT COALESCE(sum(o.revenue), 0) FROM orders o WHERE o.collaborator_id = c.id AND o.deleted_at IS NULL) AS total_revenue
         FROM collaborators c
         WHERE c.deleted_at IS NULL
         ORDER BY c.is_boss DESC, c.id ASC`,
      );
      res.json(result.rows.map(mapRow));
    } catch (err) {
      next(err);
    }
  });

  router.get('/next-code', async (_req, res, next) => {
    try {
      res.json({ code: await nextCode(db, 'collaborators', 'CTV-') });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      const parsed = collaboratorSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Dữ liệu không hợp lệ' });
        return;
      }
      const { code, name, commissionRate, active } = parsed.data;
      const result = await db.query(
        `INSERT INTO collaborators (code, name, commission_rate, is_boss, active)
         VALUES ($1, $2, $3, false, $4) RETURNING *`,
        [code, name, commissionRate, active],
      );
      const created = mapRow(result.rows[0]);
      await logAction(db, req.admin!.username, 'CREATE', 'collaborator', created.id, null, created);
      res.status(201).json(created);
    } catch (err) {
      if (isUniqueError(err)) {
        res.status(409).json({ error: 'Mã CTV đã tồn tại' });
        return;
      }
      next(err);
    }
  });

  router.put('/:id', async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      const parsed = collaboratorSchema.safeParse(req.body);
      if (!parsed.success || !Number.isInteger(id)) {
        res.status(400).json({ error: 'Dữ liệu không hợp lệ' });
        return;
      }
      const before = await db.query('SELECT * FROM collaborators WHERE id = $1 AND deleted_at IS NULL', [id]);
      if (before.rows.length === 0) {
        res.status(404).json({ error: 'Không tìm thấy CTV' });
        return;
      }
      const { code, name, commissionRate, active } = parsed.data;
      if (before.rows[0].is_boss && (commissionRate !== 0 || !active)) {
        res.status(400).json({ error: 'Boss luôn có hoa hồng 0% và không thể ngưng hợp tác' });
        return;
      }
      const result = await db.query(
        `UPDATE collaborators SET code = $1, name = $2, commission_rate = $3, active = $4, updated_at = now()
         WHERE id = $5 RETURNING *`,
        [code, name, commissionRate, active, id],
      );
      const updated = mapRow(result.rows[0]);
      await logAction(db, req.admin!.username, 'UPDATE', 'collaborator', id, mapRow(before.rows[0]), updated);
      res.json(updated);
    } catch (err) {
      if (isUniqueError(err)) {
        res.status(409).json({ error: 'Mã CTV đã tồn tại' });
        return;
      }
      next(err);
    }
  });

  router.delete('/:id', async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      const before = await db.query('SELECT * FROM collaborators WHERE id = $1 AND deleted_at IS NULL', [id]);
      if (before.rows.length === 0) {
        res.status(404).json({ error: 'Không tìm thấy CTV' });
        return;
      }
      if (before.rows[0].is_boss) {
        res.status(400).json({ error: 'Không thể xóa tài khoản Boss' });
        return;
      }
      const linked = await db.query('SELECT count(*)::int AS cnt FROM orders WHERE collaborator_id = $1 AND deleted_at IS NULL', [id]);
      if (linked.rows[0] && Number(linked.rows[0].cnt) > 0) {
        res.status(409).json({ error: 'CTV đã có đơn hàng; vui lòng chuyển sang "Ngưng hợp tác" để giữ lịch sử.' });
        return;
      }
      await db.query('UPDATE collaborators SET deleted_at = now(), updated_at = now() WHERE id = $1', [id]);
      await logAction(db, req.admin!.username, 'DELETE', 'collaborator', id, mapRow(before.rows[0]), null);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
