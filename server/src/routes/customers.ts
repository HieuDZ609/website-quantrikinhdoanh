import { Router } from 'express';
import type { Db } from '../db.js';
import { logAction } from '../auth.js';
import { nextCode } from '../lib/helpers.js';
import { customerSchema } from '../lib/validation.js';

function isUniqueError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && 'code' in err && (err as { code?: string }).code === '23505';
}

export function customersRouter(db: Db): Router {
  const router = Router();

  router.get('/', async (req, res, next) => {
    try {
      const q = String(req.query.q ?? '').trim();
      const result = await db.query(
        `SELECT c.*,
                (SELECT count(*)::int FROM orders o WHERE o.customer_id = c.id AND o.deleted_at IS NULL) AS order_count
         FROM customers c
         WHERE c.deleted_at IS NULL
           AND ($1 = '' OR c.code ILIKE '%' || $1 || '%' OR c.name ILIKE '%' || $1 || '%'
                OR c.phone ILIKE '%' || $1 || '%' OR c.address ILIKE '%' || $1 || '%')
         ORDER BY c.id DESC`,
        [q],
      );
      res.json(result.rows.map(NumberStrings));
    } catch (err) {
      next(err);
    }
  });

  router.get('/next-code', async (_req, res, next) => {
    try {
      res.json({ code: await nextCode(db, 'customers', 'KH-') });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      const result = await db.query(
        `SELECT c.*,
                (SELECT count(*)::int FROM orders o WHERE o.customer_id = c.id AND o.deleted_at IS NULL) AS order_count
         FROM customers c WHERE c.id = $1 AND c.deleted_at IS NULL`,
        [id],
      );
      if (result.rows.length === 0) {
        res.status(404).json({ error: 'Không tìm thấy khách hàng' });
        return;
      }
      const orders = await db.query(
        `SELECT o.id, o.code, o.order_date, o.total_amount, o.revenue,
                o.payment_status, o.shipping_status
         FROM orders o WHERE o.customer_id = $1 AND o.deleted_at IS NULL
         ORDER BY o.order_date DESC, o.id DESC`,
        [id],
      );
      res.json({ ...NumberStrings(result.rows[0]), orders: orders.rows });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      const parsed = customerSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Dữ liệu không hợp lệ' });
        return;
      }
      const { code, name, address, phone, note } = parsed.data;
      const result = await db.query(
        `INSERT INTO customers (code, name, address, phone, note)
         VALUES ($1, $2, $3, $4, $5) RETURNING *`,
        [code, name, address, phone, note],
      );
      const created = NumberStrings(result.rows[0]);
      await logAction(db, req.admin!.username, 'CREATE', 'customer', created.id, null, created);
      res.status(201).json(created);
    } catch (err) {
      if (isUniqueError(err)) {
        res.status(409).json({ error: 'Mã khách hàng đã tồn tại' });
        return;
      }
      next(err);
    }
  });

  router.put('/:id', async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      const parsed = customerSchema.safeParse(req.body);
      if (!parsed.success || !Number.isInteger(id)) {
        res.status(400).json({ error: 'Dữ liệu không hợp lệ' });
        return;
      }
      const { code, name, address, phone, note } = parsed.data;
      const before = await db.query('SELECT * FROM customers WHERE id = $1 AND deleted_at IS NULL', [id]);
      if (before.rows.length === 0) {
        res.status(404).json({ error: 'Không tìm thấy khách hàng' });
        return;
      }
      const result = await db.query(
        `UPDATE customers SET code = $1, name = $2, address = $3, phone = $4, note = $5, updated_at = now()
         WHERE id = $6 RETURNING *`,
        [code, name, address, phone, note, id],
      );
      const updated = NumberStrings(result.rows[0]);
      await logAction(db, req.admin!.username, 'UPDATE', 'customer', id, NumberStrings(before.rows[0]), updated);
      res.json(updated);
    } catch (err) {
      if (isUniqueError(err)) {
        res.status(409).json({ error: 'Mã khách hàng đã tồn tại' });
        return;
      }
      next(err);
    }
  });

  router.delete('/:id', async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      const before = await db.query('SELECT * FROM customers WHERE id = $1 AND deleted_at IS NULL', [id]);
      if (before.rows.length === 0) {
        res.status(404).json({ error: 'Không tìm thấy khách hàng' });
        return;
      }
      const linked = await db.query('SELECT count(*)::int AS cnt FROM orders WHERE customer_id = $1 AND deleted_at IS NULL', [id]);
      if (linked.rows[0] && Number(linked.rows[0].cnt) > 0) {
        res.status(409).json({ error: 'Khách hàng đã có đơn hàng; chỉ có thể ngưng theo dõi, không xóa để giữ lịch sử.' });
        return;
      }
      await db.query('UPDATE customers SET deleted_at = now(), updated_at = now() WHERE id = $1', [id]);
      await logAction(db, req.admin!.username, 'DELETE', 'customer', id, NumberStrings(before.rows[0]), null);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

function NumberStrings(row: Record<string, unknown>) {
  return { ...row, id: Number(row.id), order_count: row.order_count !== undefined ? Number(row.order_count) : undefined };
}
