import { Router } from 'express';
import type { Db } from '../db.js';
import { num } from '../lib/helpers.js';

const TZ = process.env.APP_TIMEZONE || 'Asia/Ho_Chi_Minh';

function todayIso(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date());
}

function parseIsoDate(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12));
}

function toIsoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function addDays(d: Date, n: number): Date {
  const copy = new Date(d);
  copy.setUTCDate(copy.getUTCDate() + n);
  return copy;
}

function mondayOf(d: Date): Date {
  const day = d.getUTCDay(); // 0=CN
  return addDays(d, day === 0 ? -6 : 1 - day);
}

export function dashboardRouter(db: Db): Router {
  const router = Router();

  router.get('/summary', async (_req, res, next) => {
    try {
      const general = await db.query<Record<string, unknown>>(
        `SELECT
           COALESCE(SUM(revenue), 0) AS total_revenue,
           COUNT(*) FILTER (WHERE revenue IS NOT NULL)::int AS eligible_orders,
           COUNT(*)::int AS total_orders,
           COUNT(*) FILTER (WHERE payment_status = 'PAID_FULL' AND shipping_status <> 'DONE')::int AS pending_shipping,
           COUNT(*) FILTER (WHERE shipping_status = 'DONE' AND payment_status <> 'PAID_FULL')::int AS pending_payment
         FROM orders WHERE deleted_at IS NULL`,
      );
      const counts = await db.query<Record<string, unknown>>(
        `SELECT
           (SELECT count(*)::int FROM customers WHERE deleted_at IS NULL) AS customers,
           (SELECT count(*)::int FROM collaborators WHERE deleted_at IS NULL) AS collaborators,
           (SELECT COALESCE(SUM(amount), 0) FROM expenses WHERE deleted_at IS NULL) AS total_expenses,
           (SELECT count(*)::int FROM expenses WHERE deleted_at IS NULL) AS expenses_count`,
      );
      const byCollaborator = await db.query<Record<string, unknown>>(
        `SELECT col.id, col.code, col.name, col.commission_rate, col.is_boss,
                COALESCE(SUM(o.revenue), 0) AS revenue,
                COUNT(o.id)::int AS order_count,
                COALESCE(SUM(o.total_amount - o.revenue), 0) AS commission
         FROM collaborators col
         LEFT JOIN orders o ON o.collaborator_id = col.id AND o.deleted_at IS NULL AND o.revenue IS NOT NULL
         WHERE col.deleted_at IS NULL
         GROUP BY col.id
         ORDER BY revenue DESC, col.id ASC`,
      );
      const recent = await db.query<Record<string, unknown>>(
        `SELECT o.id, o.code, o.order_date, o.total_amount, o.revenue, o.payment_status, o.shipping_status,
                c.code AS customer_code, c.name AS customer_name, col.name AS collaborator_name
         FROM orders o
         JOIN customers c ON c.id = o.customer_id
         JOIN collaborators col ON col.id = o.collaborator_id
         WHERE o.deleted_at IS NULL
         ORDER BY o.created_at DESC, o.id DESC LIMIT 6`,
      );
      const g = general.rows[0] ?? {};
      const c = counts.rows[0] ?? {};
      res.json({
        totalRevenue: num(g.total_revenue),
        eligibleOrders: Number(g.eligible_orders ?? 0),
        totalOrders: Number(g.total_orders ?? 0),
        pendingShipping: Number(g.pending_shipping ?? 0),
        pendingPayment: Number(g.pending_payment ?? 0),
        customersCount: Number(c.customers ?? 0),
        collaboratorsCount: Number(c.collaborators ?? 0),
        totalExpenses: num(c.total_expenses),
        expensesCount: Number(c.expenses_count ?? 0),
        revenueByCollaborator: byCollaborator.rows.map((r) => ({
          id: Number(r.id), code: r.code, name: r.name,
          commissionRate: num(r.commission_rate), isBoss: Boolean(r.is_boss),
          revenue: num(r.revenue), orderCount: Number(r.order_count), commission: num(r.commission),
        })),
        recentOrders: recent.rows.map((r) => ({
          id: Number(r.id), code: r.code, order_date: r.order_date,
          total_amount: num(r.total_amount), revenue: r.revenue === null ? null : num(r.revenue),
          payment_status: r.payment_status, shipping_status: r.shipping_status,
          customer_code: r.customer_code, customer_name: r.customer_name,
          collaborator_name: r.collaborator_name,
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/revenue', async (req, res, next) => {
    try {
      const mode = String(req.query.mode ?? 'week');
      const collaboratorId = req.query.collaboratorId ? Number(req.query.collaboratorId) : null;
      const baseParams: unknown[] = [];
      const baseClauses = ['o.deleted_at IS NULL', 'o.revenue IS NOT NULL'];
      if (collaboratorId) {
        baseParams.push(collaboratorId);
        baseClauses.push(`o.collaborator_id = $${baseParams.length}`);
      }
      const today = todayIso();

      if (mode === 'week') {
        const period = String(req.query.period || today);
        const start = mondayOf(parseIsoDate(period));
        const end = addDays(start, 6);
        const params = [...baseParams, toIsoDate(start), toIsoDate(end)];
        const sql = `
          SELECT to_char(o.order_date, 'YYYY-MM-DD') AS bucket,
                 COALESCE(SUM(o.revenue), 0) AS revenue,
                 COUNT(*)::int AS order_count,
                 COALESCE(SUM(o.total_amount), 0) AS total_amount,
                 COALESCE(SUM(o.total_amount - o.revenue), 0) AS commission
          FROM orders o
          WHERE ${baseClauses.join(' AND ')}
            AND o.order_date >= $${params.length - 1}::date AND o.order_date <= $${params.length}::date
          GROUP BY o.order_date ORDER BY o.order_date`;
        const result = await db.query<Record<string, unknown>>(sql, params);
        const byDay = new Map(result.rows.map((r) => [String(r.bucket), r]));
        const labels = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
        const buckets = labels.map((label, i) => {
          const date = toIsoDate(addDays(start, i));
          const r = byDay.get(date);
          return {
            key: date, label, date,
            revenue: r ? num(r.revenue) : 0,
            orderCount: r ? Number(r.order_count) : 0,
            totalAmount: r ? num(r.total_amount) : 0,
            commission: r ? num(r.commission) : 0,
          };
        });
        res.json({
          mode, period: toIsoDate(start),
          rangeLabel: `${fmtDate(toIsoDate(start))} – ${fmtDate(toIsoDate(end))}`,
          totalRevenue: buckets.reduce((s, b) => s + b.revenue, 0),
          totalOrders: buckets.reduce((s, b) => s + b.orderCount, 0),
          buckets,
        });
        return;
      }

      if (mode === 'month') {
        const year = Number(String(req.query.period || today).slice(0, 4));
        const start = `${year}-01-01`, end = `${year}-12-31`;
        const params = [...baseParams, start, end];
        const sql = `
          SELECT EXTRACT(MONTH FROM o.order_date)::int AS bucket,
                 COALESCE(SUM(o.revenue), 0) AS revenue,
                 COUNT(*)::int AS order_count,
                 COALESCE(SUM(o.total_amount), 0) AS total_amount,
                 COALESCE(SUM(o.total_amount - o.revenue), 0) AS commission
          FROM orders o
          WHERE ${baseClauses.join(' AND ')}
            AND o.order_date >= $${params.length - 1}::date AND o.order_date <= $${params.length}::date
          GROUP BY 1 ORDER BY 1`;
        const result = await db.query<Record<string, unknown>>(sql, params);
        const byMonth = new Map(result.rows.map((r) => [Number(r.bucket), r]));
        const buckets = Array.from({ length: 12 }, (_, i) => {
          const m = i + 1;
          const r = byMonth.get(m);
          return {
            key: `${year}-${String(m).padStart(2, '0')}`, label: `Tháng ${m}`,
            revenue: r ? num(r.revenue) : 0,
            orderCount: r ? Number(r.order_count) : 0,
            totalAmount: r ? num(r.total_amount) : 0,
            commission: r ? num(r.commission) : 0,
          };
        });
        res.json({
          mode, period: String(year), rangeLabel: `Năm ${year}`,
          totalRevenue: buckets.reduce((s, b) => s + b.revenue, 0),
          totalOrders: buckets.reduce((s, b) => s + b.orderCount, 0),
          buckets,
        });
        return;
      }

      if (mode === 'year') {
        const sql = `
          SELECT EXTRACT(YEAR FROM o.order_date)::int AS bucket,
                 COALESCE(SUM(o.revenue), 0) AS revenue,
                 COUNT(*)::int AS order_count,
                 COALESCE(SUM(o.total_amount), 0) AS total_amount,
                 COALESCE(SUM(o.total_amount - o.revenue), 0) AS commission
          FROM orders o
          WHERE ${baseClauses.join(' AND ')}
          GROUP BY 1 ORDER BY 1`;
        const result = await db.query<Record<string, unknown>>(sql, baseParams);
        const buckets = result.rows.map((r) => ({
          key: String(r.bucket), label: String(r.bucket),
          revenue: num(r.revenue),
          orderCount: Number(r.order_count),
          totalAmount: num(r.total_amount),
          commission: num(r.commission),
        }));
        res.json({
          mode, period: today.slice(0, 4), rangeLabel: 'Tất cả các năm',
          totalRevenue: buckets.reduce((s, b) => s + b.revenue, 0),
          totalOrders: buckets.reduce((s, b) => s + b.orderCount, 0),
          buckets,
        });
        return;
      }

      res.status(400).json({ error: 'mode phải là week, month hoặc year' });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

function fmtDate(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}
