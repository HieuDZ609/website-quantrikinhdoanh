import 'dotenv/config';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import cookieParser from 'cookie-parser';
import express, { type NextFunction, type Request, type Response } from 'express';
import { requireAuth } from './auth.js';
import { createDb, type Db } from './db.js';
import { authRouter, bootstrapAdmin, validateEnvPasswordHash } from './routes/auth.js';
import { collaboratorsRouter } from './routes/collaborators.js';
import { customersRouter } from './routes/customers.js';
import { dashboardRouter } from './routes/dashboard.js';
import { ordersRouter } from './routes/orders.js';
import { expensesRouter } from './routes/expenses.js';
import { seedDemo } from './seedDemo.js';

const here = dirname(fileURLToPath(import.meta.url));

export function createApp(db: Db) {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));
  app.use(cookieParser());

  app.get('/api/health', (_req, res) => res.json({ ok: true, db: db.kind }));
  app.use('/api/auth', authRouter(db));

  // Mọi API còn lại đều yêu cầu đăng nhập Admin
  app.use('/api/customers', requireAuth(db), customersRouter(db));
  app.use('/api/collaborators', requireAuth(db), collaboratorsRouter(db));
  app.use('/api/orders', requireAuth(db), ordersRouter(db));
  app.use('/api/expenses', requireAuth(db), expensesRouter(db));
  app.use('/api/dashboard', requireAuth(db), dashboardRouter(db));
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Không tìm thấy API' }));

  // Phục vụ bản build frontend (nếu có)
  const webDist = resolve(here, '..', '..', 'web', 'dist');
  if (existsSync(webDist)) {
    app.use(express.static(webDist, { index: false }));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) return next();
      res.sendFile(resolve(webDist, 'index.html'));
    });
  }

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[API error]', err);
    res.status(500).json({ error: 'Lỗi máy chủ nội bộ' });
  });

  return app;
}

export async function bootstrap(db: Db) {
  validateEnvPasswordHash(process.env.ADMIN_PASSWORD_HASH);
  // Migration nhẹ cho DB đã tạo trước khi có cột completed_at
  await db.exec('ALTER TABLE orders ADD COLUMN IF NOT EXISTS completed_at timestamptz;');
  await db.exec('UPDATE orders SET completed_at = COALESCE(updated_at, now()) WHERE revenue IS NOT NULL AND completed_at IS NULL;');
  // Migration cho DB đã tạo trước khi có bảng chi tiêu
  await db.exec(`CREATE TABLE IF NOT EXISTS expenses (
    id           bigserial PRIMARY KEY,
    code         varchar(32) NOT NULL UNIQUE,
    expense_date date NOT NULL DEFAULT CURRENT_DATE,
    category     varchar(32) NOT NULL DEFAULT 'OTHER',
    title        varchar(255) NOT NULL,
    amount       numeric(14,2) NOT NULL CHECK (amount >= 0),
    payee        varchar(255) NOT NULL DEFAULT '',
    order_id     bigint REFERENCES orders(id),
    note         text NOT NULL DEFAULT '',
    created_at   timestamptz NOT NULL DEFAULT now(),
    updated_at   timestamptz NOT NULL DEFAULT now(),
    deleted_at   timestamptz
  );`);
  const admin = await bootstrapAdmin(db);
  const boss = await db.query('SELECT id FROM collaborators WHERE is_boss = true AND deleted_at IS NULL');
  if (boss.rows.length === 0) {
    await db.query(
      `INSERT INTO collaborators (code, name, commission_rate, is_boss, active)
       VALUES ('BOSS', 'Boss', 0, true, true)`,
    );
  }
  if (process.env.SEED_DEMO === 'true') {
    await seedDemo(db);
  }
  return admin;
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const db = await createDb(process.env.DATABASE_URL);
  const admin = await bootstrap(db);
  const port = Number(process.env.PORT ?? 3001);
  createApp(db).listen(port, '0.0.0.0', () => {
    console.log(`\n☀️  SolarAdmin API chạy tại http://localhost:${port} (DB: ${db.kind})`);
    console.log(`   Tài khoản Admin: ${admin.username}`);
    if (admin.defaultPassword) {
      console.log(`   ⚠️  Mật khẩu mặc định (dev): ${admin.defaultPassword} — đổi ngay trong giao diện!`);
    }
  });
}
