import { Router } from 'express';
import type { Db } from '../db.js';
import { logAction } from '../auth.js';
import { csvResponse, nextExpenseCode, num } from '../lib/helpers.js';
import { roundVnd } from '../lib/money.js';
import { expenseSchema } from '../lib/validation.js';

export const EXPENSE_CATEGORY_LABEL: Record<string, string> = {
  GOODS: 'Nhập hàng / Vốn hàng',
  SHIPPING: 'Vận chuyển / Ship',
  PACKAGING: 'Đóng gói / Vật tư',
  COMMISSION: 'Hoa hồng / Thưởng CTV',
  RENT: 'Thuê / Mặt bằng / Kho',
  SALARY: 'Lương / Nhân công',
  MARKETING: 'Quảng cáo / Marketing',
  UTILITY: 'Điện nước / Văn phòng',
  OTHER: 'Khác',
};

const SELECT = `SELECT e.*, o.code AS order_code
                FROM expenses e
                LEFT JOIN orders o ON o.id = e.order_id`;

function mapExpense(r: Record<string, unknown>) {
  return {
    id: Number(r.id),
    code: String(r.code),
    expense_date: String(r.expense_date).slice(0, 10),
    category: String(r.category),
    title: String(r.title),
    amount: num(r.amount),
    payee: String(r.payee ?? ''),
    order_id: r.order_id === null || r.order_id === undefined ? null : Number(r.order_id),
    order_code: r.order_code === null || r.order_code === undefined ? null : String(r.order_code),
    note: String(r.note ?? ''),
    created_at: r.created_at,
  };
}

function buildFilter(query: Record<string, unknown>) {
  const clauses: string[] = [`e.deleted_at IS ${query.tab === 'deleted' ? 'NOT NULL' : 'NULL'}`];
  const params: unknown[] = [];
  const add = (sql: (p: string) => string, value: unknown) => {
    params.push(value);
    clauses.push(sql(`$${params.length}`));
  };
  const q = String(query.q ?? '').trim();
  if (q) add((p) => `(e.code ILIKE '%' || ${p} || '%' OR e.title ILIKE '%' || ${p} || '%'
    OR e.payee ILIKE '%' || ${p} || '%' OR e.note ILIKE '%' || ${p} || '%'
    OR o.code ILIKE '%' || ${p} || '%')`, q);
  if (query.category) add((p) => `e.category = ${p}`, String(query.category));
  if (query.from) add((p) => `e.expense_date >= ${p}::date`, String(query.from));
  if (query.to) add((p) => `e.expense_date <= ${p}::date`, String(query.to));
  return { where: clauses.join(' AND '), params };
}

export function expensesRouter(db: Db): Router {
  const router = Router();

  router.get('/', async (req, res, next) => {
    try {
      const f = buildFilter(req.query as Record<string, unknown>);
      const result = await db.query<Record<string, unknown>>(
        `${SELECT} WHERE ${f.where} ORDER BY e.expense_date DESC, e.id DESC`, f.params,
      );
      res.json(result.rows.map(mapExpense));
    } catch (err) { next(err); }
  });

  router.get('/next-code', async (_req, res, next) => {
    try { res.json({ code: await nextExpenseCode(db) }); }
    catch (err) { next(err); }
  });

  router.get('/counts', async (_req, res, next) => {
    try {
      const result = await db.query<Record<string, unknown>>(
        `SELECT count(*) FILTER (WHERE deleted_at IS NULL)::int AS active,
                count(*) FILTER (WHERE deleted_at IS NOT NULL)::int AS deleted
         FROM expenses`,
      );
      res.json(result.rows[0] ?? { active: 0, deleted: 0 });
    } catch (err) { next(err); }
  });

  router.get('/summary', async (req, res, next) => {
    try {
      const f = buildFilter({ ...(req.query as Record<string, unknown>), tab: 'active' });
      const total = await db.query<Record<string, unknown>>(
        `SELECT COALESCE(SUM(e.amount), 0) AS total, count(*)::int AS count
         FROM expenses e LEFT JOIN orders o ON o.id = e.order_id WHERE ${f.where}`,
        f.params,
      );
      const cats = await db.query<Record<string, unknown>>(
        `SELECT category, COALESCE(SUM(amount), 0) AS total, count(*)::int AS count
         FROM expenses WHERE deleted_at IS NULL GROUP BY category ORDER BY total DESC`,
      );
      const t = total.rows[0] ?? {};
      res.json({
        totalAmount: num(t.total),
        count: Number(t.count ?? 0),
        byCategory: cats.rows.map((c) => ({
          category: String(c.category),
          label: EXPENSE_CATEGORY_LABEL[String(c.category)] ?? String(c.category),
          total: num(c.total),
          count: Number(c.count ?? 0),
        })),
      });
    } catch (err) { next(err); }
  });

  router.get('/export', async (req, res, next) => {
    try {
      const f = buildFilter(req.query as Record<string, unknown>);
      const result = await db.query<Record<string, unknown>>(
        `${SELECT} WHERE ${f.where} ORDER BY e.expense_date DESC, e.id DESC`, f.params,
      );
      const headers = ['Mã chi', 'Ngày chi', 'Nhóm chi', 'Nội dung', 'Số tiền', 'Người nhận / bên nhận', 'Mã đơn liên quan', 'Note'];
      const rows = result.rows.map((r) => {
        const e = mapExpense(r);
        return [e.code, e.expense_date, EXPENSE_CATEGORY_LABEL[e.category] ?? e.category,
          e.title, e.amount, e.payee, e.order_code ?? '', e.note];
      });
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="chi-tieu.csv"');
      res.send(csvResponse(headers, rows));
    } catch (err) { next(err); }
  });

  router.get('/:id', async (req, res, next) => {
    try {
      const result = await db.query<Record<string, unknown>>(`${SELECT} WHERE e.id = $1`, [Number(req.params.id)]);
      if (!result.rows.length) { res.status(404).json({ error: 'Không tìm thấy khoản chi' }); return; }
      res.json(mapExpense(result.rows[0]));
    } catch (err) { next(err); }
  });

  router.post('/', async (req, res, next) => {
    try {
      const parsed = expenseSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Dữ liệu không hợp lệ' });
        return;
      }
      const d = parsed.data;
      if (d.orderId !== null) {
        const exists = await db.query('SELECT 1 FROM orders WHERE id = $1 AND deleted_at IS NULL', [d.orderId]);
        if (!exists.rows.length) { res.status(400).json({ error: 'Đơn hàng liên quan không tồn tại' }); return; }
      }
      const amount = roundVnd(d.amount);
      const result = await db.query<Record<string, unknown>>(
        `INSERT INTO expenses (code, expense_date, category, title, amount, payee, order_id, note)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
        [d.code, d.expenseDate, d.category, d.title, amount, d.payee, d.orderId, d.note],
      );
      const id = Number(result.rows[0].id);
      const saved = await db.query<Record<string, unknown>>(`${SELECT} WHERE e.id = $1`, [id]);
      await logAction(db, req.admin!.username, 'CREATE', 'expense', id, null, mapExpense(saved.rows[0]));
      res.status(201).json(mapExpense(saved.rows[0]));
    } catch (err: any) {
      if (err?.code === '23505') { res.status(409).json({ error: 'Mã khoản chi đã tồn tại' }); return; }
      next(err);
    }
  });

  router.put('/:id', async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      const parsed = expenseSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Dữ liệu không hợp lệ' });
        return;
      }
      const beforeRes = await db.query<Record<string, unknown>>(`${SELECT} WHERE e.id = $1 AND e.deleted_at IS NULL`, [id]);
      if (!beforeRes.rows.length) { res.status(404).json({ error: 'Không tìm thấy khoản chi' }); return; }
      const d = parsed.data;
      if (d.orderId !== null) {
        const exists = await db.query('SELECT 1 FROM orders WHERE id = $1 AND deleted_at IS NULL', [d.orderId]);
        if (!exists.rows.length) { res.status(400).json({ error: 'Đơn hàng liên quan không tồn tại' }); return; }
      }
      const amount = roundVnd(d.amount);
      await db.query(
        `UPDATE expenses SET code=$1, expense_date=$2, category=$3, title=$4, amount=$5,
           payee=$6, order_id=$7, note=$8, updated_at=now() WHERE id=$9`,
        [d.code, d.expenseDate, d.category, d.title, amount, d.payee, d.orderId, d.note, id],
      );
      const afterRes = await db.query<Record<string, unknown>>(`${SELECT} WHERE e.id = $1`, [id]);
      await logAction(db, req.admin!.username, 'UPDATE', 'expense', id,
        mapExpense(beforeRes.rows[0]), mapExpense(afterRes.rows[0]));
      res.json(mapExpense(afterRes.rows[0]));
    } catch (err: any) {
      if (err?.code === '23505') { res.status(409).json({ error: 'Mã khoản chi đã tồn tại' }); return; }
      next(err);
    }
  });

  router.delete('/:id', async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      const before = await db.query<Record<string, unknown>>(`${SELECT} WHERE e.id = $1 AND e.deleted_at IS NULL`, [id]);
      if (!before.rows.length) { res.status(404).json({ error: 'Không tìm thấy khoản chi' }); return; }
      await db.query('UPDATE expenses SET deleted_at = now(), updated_at = now() WHERE id = $1', [id]);
      await logAction(db, req.admin!.username, 'DELETE', 'expense', id, mapExpense(before.rows[0]), null);
      res.json({ ok: true });
    } catch (err) { next(err); }
  });

  router.post('/:id/restore', async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      const found = await db.query('SELECT id FROM expenses WHERE id = $1 AND deleted_at IS NOT NULL', [id]);
      if (!found.rows.length) { res.status(404).json({ error: 'Không tìm thấy khoản chi đã xóa' }); return; }
      await db.query('UPDATE expenses SET deleted_at = NULL, updated_at = now() WHERE id = $1', [id]);
      await logAction(db, req.admin!.username, 'RESTORE', 'expense', id);
      res.json({ ok: true });
    } catch (err) { next(err); }
  });

  return router;
}
