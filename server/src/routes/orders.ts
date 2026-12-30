import { Router, type Request } from 'express';
import type { Db } from '../db.js';
import { logAction } from '../auth.js';
import { calculateOrderMoney, type PaymentStatus, type ShippingStatus } from '../lib/money.js';
import { csvResponse, nextOrderCode, num, nullableNum } from '../lib/helpers.js';
import { orderSchema } from '../lib/validation.js';

type Filter = { where: string; params: unknown[] };

function buildFilter(req: Request): Filter {
  const tab = String(req.query.tab ?? 'active');
  const hasRevenue = req.query.hasRevenue === 'true';
  const clauses: string[] = [];
  const params: unknown[] = [];
  const add = (sql: (p: string) => string, value: unknown) => {
    params.push(value);
    clauses.push(sql(`$${params.length}`));
  };

  if (tab === 'deleted') {
    clauses.push('o.deleted_at IS NOT NULL');
  } else {
    clauses.push('o.deleted_at IS NULL');
    // Đơn đủ điều kiện (full + xong) tự chuyển sang tab "Đã hoàn thành" sau 1 ngày.
    // Khi bật "Chỉ đơn có doanh thu" thì bỏ qua ranh giới 1 ngày để hiện tất cả.
    if (!hasRevenue) {
      if (tab === 'completed') clauses.push("o.completed_at IS NOT NULL AND o.completed_at <= now() - interval '1 day'");
      else clauses.push("(o.completed_at IS NULL OR o.completed_at > now() - interval '1 day')");
    }
  }

  const q = String(req.query.q ?? '').trim();
  if (q) {
    add((p) => `(o.code ILIKE '%' || ${p} || '%' OR c.code ILIKE '%' || ${p} || '%' OR c.name ILIKE '%' || ${p} || '%'
         OR o.note ILIKE '%' || ${p} || '%' OR EXISTS (
           SELECT 1 FROM order_items oi WHERE oi.order_id = o.id AND oi.product_name ILIKE '%' || ${p} || '%'
         ))`, q);
  }
  if (req.query.customerId) add((p) => `o.customer_id = ${p}`, Number(req.query.customerId));
  if (req.query.collaboratorId) add((p) => `o.collaborator_id = ${p}`, Number(req.query.collaboratorId));
  const payment = String(req.query.paymentStatus ?? '');
  if (payment === 'NOT_PAID_FULL') clauses.push("o.payment_status <> 'PAID_FULL'");
  else if (payment) add((p) => `o.payment_status = ${p}::payment_status`, payment);
  const shipping = String(req.query.shippingStatus ?? '');
  if (shipping === 'NOT_DONE') clauses.push("o.shipping_status <> 'DONE'");
  else if (shipping) add((p) => `o.shipping_status = ${p}::shipping_status`, shipping);
  if (req.query.from) add((p) => `o.order_date >= ${p}::date`, String(req.query.from));
  if (req.query.to) add((p) => `o.order_date <= ${p}::date`, String(req.query.to));
  if (hasRevenue) clauses.push('o.revenue IS NOT NULL');

  return { where: clauses.join(' AND '), params };
}

const ORDER_SELECT = `
  SELECT o.*,
         c.code AS customer_code, c.name AS customer_name,
         col.code AS collaborator_code, col.name AS collaborator_name, col.is_boss AS collaborator_is_boss
  FROM orders o
  JOIN customers c ON c.id = o.customer_id
  JOIN collaborators col ON col.id = o.collaborator_id
`;

function mapOrder(row: Record<string, unknown>, items: Record<string, unknown>[] = []): Record<string, any> {
  return {
    ...row,
    id: Number(row.id),
    customer_id: Number(row.customer_id),
    collaborator_id: Number(row.collaborator_id),
    commission_rate_snapshot: num(row.commission_rate_snapshot),
    discount_amount: num(row.discount_amount),
    subtotal_amount: num(row.subtotal_amount),
    total_amount: num(row.total_amount),
    revenue: nullableNum(row.revenue),
    collaborator_is_boss: Boolean(row.collaborator_is_boss),
    items: items.map((it) => ({
      id: Number(it.id),
      order_id: Number(it.order_id),
      product_name: it.product_name,
      quantity: num(it.quantity),
      unit_price: num(it.unit_price),
      line_total: num(it.line_total),
    })),
  };
}

async function fetchItems(db: Db, orderIds: number[]): Promise<Map<number, Record<string, unknown>[]>> {
  const map = new Map<number, Record<string, unknown>[]>();
  if (orderIds.length === 0) return map;
  const result = await db.query<Record<string, unknown>>(
    `SELECT * FROM order_items WHERE order_id = ANY($1::bigint[]) ORDER BY id ASC`,
    [orderIds],
  );
  for (const row of result.rows) {
    const orderId = Number(row.order_id);
    if (!map.has(orderId)) map.set(orderId, []);
    map.get(orderId)!.push(row);
  }
  return map;
}

function isUniqueError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && 'code' in err && (err as { code?: string }).code === '23505';
}

const PAYMENT_LABEL: Record<PaymentStatus, string> = {
  UNPAID: 'Chưa cọc', DEPOSIT_30: 'Cọc 30%', DEPOSIT_50: 'Cọc 50%', PAID_FULL: 'Thanh toán full',
};
const SHIPPING_LABEL: Record<ShippingStatus, string> = {
  NOT_ORDERED: 'Chưa order', ORDERED: 'Đã order', SHIPPING: 'Đang vận chuyển',
  DELIVERED: 'Đã nhận hàng', DONE: 'Đã xong',
};

export function ordersRouter(db: Db): Router {
  const router = Router();

  router.get('/', async (req, res, next) => {
    try {
      const filter = buildFilter(req);
      const result = await db.query<Record<string, unknown>>(
        `${ORDER_SELECT} WHERE ${filter.where} ORDER BY o.order_date DESC, o.id DESC`,
        filter.params,
      );
      const itemsByOrder = await fetchItems(db, result.rows.map((r) => Number(r.id)));
      res.json(result.rows.map((r) => mapOrder(r, itemsByOrder.get(Number(r.id)) ?? [])));
    } catch (err) {
      next(err);
    }
  });

  router.get('/next-code', async (_req, res, next) => {
    try {
      res.json({ code: await nextOrderCode(db) });
    } catch (err) {
      next(err);
    }
  });

  router.get('/counts', async (_req, res, next) => {
    try {
      const result = await db.query<Record<string, unknown>>(
        `SELECT
           count(*) FILTER (WHERE deleted_at IS NULL AND (completed_at IS NULL OR completed_at > now() - interval '1 day'))::int AS active,
           count(*) FILTER (WHERE deleted_at IS NULL AND completed_at <= now() - interval '1 day')::int AS completed,
           count(*) FILTER (WHERE deleted_at IS NOT NULL)::int AS deleted
         FROM orders`,
      );
      res.json(result.rows[0] ?? { active: 0, completed: 0, deleted: 0 });
    } catch (err) {
      next(err);
    }
  });

  router.get('/export', async (req, res, next) => {
    try {
      const filter = buildFilter(req);
      const result = await db.query<Record<string, unknown>>(
        `${ORDER_SELECT} WHERE ${filter.where} ORDER BY o.order_date DESC, o.id DESC`,
        filter.params,
      );
      const itemsByOrder = await fetchItems(db, result.rows.map((r) => Number(r.id)));
      const headers = [
        'Mã đơn', 'Ngày đặt', 'Mã khách', 'Tên khách', 'Sản phẩm', 'Tổng tiền hàng',
        'Ưu đãi', 'Ghi chú ưu đãi', 'Thành tiền', 'Người ghi', 'Hoa hồng (%)',
        'Tình trạng thanh toán', 'Tình trạng vận chuyển', 'Doanh thu', 'Note',
      ];
      const rows = result.rows.map((r) => {
        const o = mapOrder(r, itemsByOrder.get(Number(r.id)) ?? []);
        return [
          o.code, o.order_date instanceof Date ? String(o.order_date).slice(0, 10) : String(o.order_date),
          o.customer_code, o.customer_name,
          (o.items as { product_name: string; quantity: number; unit_price: number }[])
            .map((i) => `${i.product_name} x${i.quantity} @${i.unit_price}`).join(' | '),
          o.subtotal_amount, o.discount_amount, o.discount_note, o.total_amount,
          o.collaborator_name, o.commission_rate_snapshot,
          PAYMENT_LABEL[o.payment_status as PaymentStatus] ?? o.payment_status,
          SHIPPING_LABEL[o.shipping_status as ShippingStatus] ?? o.shipping_status,
          o.revenue ?? '', o.note,
        ];
      });
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="don-hang.csv"');
      res.send(csvResponse(headers, rows));
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      const result = await db.query<Record<string, unknown>>(`${ORDER_SELECT} WHERE o.id = $1`, [id]);
      if (result.rows.length === 0) {
        res.status(404).json({ error: 'Không tìm thấy đơn hàng' });
        return;
      }
      const itemsByOrder = await fetchItems(db, [id]);
      const logs = await db.query(
        `SELECT id, action, created_at FROM activity_logs WHERE entity_type = 'order' AND entity_id = $1 ORDER BY id DESC LIMIT 10`,
        [id],
      );
      res.json({ ...mapOrder(result.rows[0], itemsByOrder.get(id) ?? []), logs: logs.rows });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      const parsed = orderSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Dữ liệu đơn không hợp lệ' });
        return;
      }
      const data = parsed.data;
      const customer = await db.query('SELECT id FROM customers WHERE id = $1 AND deleted_at IS NULL', [data.customerId]);
      const collaborator = await db.query<{ commission_rate: string }>(
        'SELECT id, commission_rate FROM collaborators WHERE id = $1 AND deleted_at IS NULL',
        [data.collaboratorId],
      );
      if (customer.rows.length === 0 || collaborator.rows.length === 0) {
        res.status(400).json({ error: 'Khách hàng hoặc CTV không tồn tại' });
        return;
      }

      const rate = num(collaborator.rows[0].commission_rate);
      const money = calculateOrderMoney(
        data.items, data.discountAmount, rate, data.paymentStatus, data.shippingStatus,
      );
      if (data.discountAmount > money.subtotal) {
        res.status(400).json({ error: 'Ưu đãi không được lớn hơn tổng tiền hàng' });
        return;
      }

      const created = await db.transaction(async (tx) => {
        const code = data.code || (await nextOrderCode(tx));
        const result = await tx.query<Record<string, unknown>>(
          `INSERT INTO orders (
             code, customer_id, order_date, collaborator_id, commission_rate_snapshot,
             discount_amount, discount_note, subtotal_amount, total_amount,
             payment_status, shipping_status, revenue, completed_at, note
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::payment_status,$11::shipping_status,$12,$13,$14)
           RETURNING *`,
          [code, data.customerId, data.orderDate, data.collaboratorId, rate,
            money.discount, data.discountNote, money.subtotal, money.total,
            data.paymentStatus, data.shippingStatus, money.revenue,
            money.revenueEligible ? new Date().toISOString() : null, data.note],
        );
        const orderId = Number(result.rows[0].id);
        const items = [];
        for (const item of data.items) {
          const lineTotal = Math.round(item.quantity * item.unitPrice + Number.EPSILON);
          const itemResult = await tx.query<Record<string, unknown>>(
            `INSERT INTO order_items (order_id, product_name, quantity, unit_price, line_total)
             VALUES ($1,$2,$3,$4,$5) RETURNING *`,
            [orderId, item.productName, item.quantity, item.unitPrice, lineTotal],
          );
          items.push(itemResult.rows[0]);
        }
        return mapOrder(result.rows[0], items);
      });
      await logAction(db, req.admin!.username, 'CREATE', 'order', created.id, null, created);
      res.status(201).json(created);
    } catch (err) {
      if (isUniqueError(err)) {
        res.status(409).json({ error: 'Mã đơn hàng đã tồn tại' });
        return;
      }
      next(err);
    }
  });

  router.put('/:id', async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      const parsed = orderSchema.safeParse(req.body);
      if (!parsed.success || !Number.isInteger(id)) {
        res.status(400).json({ error: (!parsed.success ? parsed.error?.issues[0]?.message : undefined) ?? 'Dữ liệu đơn không hợp lệ' });
        return;
      }
      const data = parsed.data;
      const beforeResult = await db.query<Record<string, unknown>>(`${ORDER_SELECT} WHERE o.id = $1 AND o.deleted_at IS NULL`, [id]);
      if (beforeResult.rows.length === 0) {
        res.status(404).json({ error: 'Không tìm thấy đơn hàng' });
        return;
      }
      const beforeItems = await fetchItems(db, [id]);
      const before = mapOrder(beforeResult.rows[0], beforeItems.get(id) ?? []);

      const collaborator = await db.query<{ commission_rate: string }>(
        'SELECT id, commission_rate FROM collaborators WHERE id = $1 AND deleted_at IS NULL',
        [data.collaboratorId],
      );
      const customer = await db.query('SELECT id FROM customers WHERE id = $1 AND deleted_at IS NULL', [data.customerId]);
      if (collaborator.rows.length === 0 || customer.rows.length === 0) {
        res.status(400).json({ error: 'Khách hàng hoặc CTV không tồn tại' });
        return;
      }
      const rate = num(collaborator.rows[0].commission_rate);
      const money = calculateOrderMoney(data.items, data.discountAmount, rate, data.paymentStatus, data.shippingStatus);
      if (data.discountAmount > money.subtotal) {
        res.status(400).json({ error: 'Ưu đãi không được lớn hơn tổng tiền hàng' });
        return;
      }

      const completedAt = money.revenueEligible
        ? (beforeResult.rows[0].completed_at ?? new Date().toISOString())
        : null;

      const updated = await db.transaction(async (tx) => {
        const result = await tx.query<Record<string, unknown>>(
          `UPDATE orders SET
             code = $1, customer_id = $2, order_date = $3, collaborator_id = $4,
             commission_rate_snapshot = $5, discount_amount = $6, discount_note = $7,
             subtotal_amount = $8, total_amount = $9,
             payment_status = $10::payment_status, shipping_status = $11::shipping_status,
             revenue = $12, completed_at = $13, note = $14, updated_at = now()
           WHERE id = $15 RETURNING *`,
          [data.code, data.customerId, data.orderDate, data.collaboratorId, rate,
            money.discount, data.discountNote, money.subtotal, money.total,
            data.paymentStatus, data.shippingStatus, money.revenue, completedAt, data.note, id],
        );
        await tx.query('DELETE FROM order_items WHERE order_id = $1', [id]);
        const items = [];
        for (const item of data.items) {
          const lineTotal = Math.round(item.quantity * item.unitPrice + Number.EPSILON);
          const itemResult = await tx.query<Record<string, unknown>>(
            `INSERT INTO order_items (order_id, product_name, quantity, unit_price, line_total)
             VALUES ($1,$2,$3,$4,$5) RETURNING *`,
            [id, item.productName, item.quantity, item.unitPrice, lineTotal],
          );
          items.push(itemResult.rows[0]);
        }
        return mapOrder(result.rows[0], items);
      });
      await logAction(db, req.admin!.username, 'UPDATE', 'order', id, before, updated);
      res.json(updated);
    } catch (err) {
      if (isUniqueError(err)) {
        res.status(409).json({ error: 'Mã đơn hàng đã tồn tại' });
        return;
      }
      next(err);
    }
  });

  router.delete('/:id', async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      const beforeResult = await db.query<Record<string, unknown>>(`${ORDER_SELECT} WHERE o.id = $1 AND o.deleted_at IS NULL`, [id]);
      if (beforeResult.rows.length === 0) {
        res.status(404).json({ error: 'Không tìm thấy đơn hàng' });
        return;
      }
      const beforeItems = await fetchItems(db, [id]);
      await db.query('UPDATE orders SET deleted_at = now(), updated_at = now() WHERE id = $1', [id]);
      await logAction(db, req.admin!.username, 'DELETE', 'order', id, mapOrder(beforeResult.rows[0], beforeItems.get(id) ?? []), null);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/restore', async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      const result = await db.query('SELECT id FROM orders WHERE id = $1 AND deleted_at IS NOT NULL', [id]);
      if (result.rows.length === 0) {
        res.status(404).json({ error: 'Không tìm thấy đơn đã xóa' });
        return;
      }
      await db.query('UPDATE orders SET deleted_at = NULL, updated_at = now() WHERE id = $1', [id]);
      await logAction(db, req.admin!.username, 'RESTORE', 'order', id);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
