import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createApp, bootstrap } from '../src/index.js';
import { createDb, type Db } from '../src/db.js';

let db: Db;
let server: ReturnType<ReturnType<typeof createApp>['listen']>;
let base: string;
let cookie = '';

before(async () => {
  process.env.ADMIN_PASSWORD_HASH = '';
  db = await createDb(undefined, 'memory');
  await bootstrap(db);
  server = createApp(db).listen(0);
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const addr = server.address();
  base = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}`;
});

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await db.close();
});

async function api(path: string, options: RequestInit = {}) {
  const res = await fetch(`${base}${path}`, {
    ...options,
    headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}), ...options.headers },
  });
  const setCookie = res.headers.get('set-cookie');
  if (setCookie) cookie = setCookie.split(';')[0];
  const text = await res.text();
  let body: any = null;
  try { body = JSON.parse(text); } catch { body = text; }
  return { status: res.status, body, res };
}

test('chặn API khi chưa đăng nhập', async () => {
  const res = await api('/api/orders');
  assert.equal(res.status, 401);
});

test('đăng nhập admin mặc định', async () => {
  const res = await api('/api/auth/login', {
    method: 'POST', body: JSON.stringify({ username: 'admin', password: 'admin1234' }),
  });
  assert.equal(res.status, 200);
  assert.ok(cookie.startsWith('solar_admin_session='));
});

test('tạo khách, CTV và đơn; kiểm tra doanh thu chỉ khi full + xong', async () => {
  const c = await api('/api/customers', {
    method: 'POST',
    body: JSON.stringify({ code: 'KH-T1', name: 'Khách Test', address: 'HCM', phone: '0900000000', note: '' }),
  });
  assert.equal(c.status, 201);
  const collaborator = await api('/api/collaborators', {
    method: 'POST',
    body: JSON.stringify({ code: 'CTV-T1', name: 'CTV Test', commissionRate: 10 }),
  });
  assert.equal(collaborator.status, 201);

  const payload = {
    code: 'DH-T1', customerId: c.body.id, orderDate: '2026-12-28', collaboratorId: collaborator.body.id,
    discountAmount: 100000, discountNote: 'khách cũ', paymentStatus: 'PAID_FULL', shippingStatus: 'DONE',
    note: 'test', items: [{ productName: 'Áo', quantity: 2, unitPrice: 300000 }],
  };
  const created = await api('/api/orders', { method: 'POST', body: JSON.stringify(payload) });
  assert.equal(created.status, 201);
  assert.equal(created.body.subtotal_amount, 600000);
  assert.equal(created.body.total_amount, 500000);
  assert.equal(created.body.revenue, 450000);

  const updated = await api(`/api/orders/${created.body.id}`, {
    method: 'PUT', body: JSON.stringify({ ...payload, paymentStatus: 'DEPOSIT_30' }),
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.body.revenue, null);

  const summary = await api('/api/dashboard/summary');
  assert.equal(summary.status, 200);
  assert.equal(summary.body.totalRevenue, 0);
  assert.equal(summary.body.totalOrders, 1);

  await api(`/api/orders/${created.body.id}`, {
    method: 'PUT', body: JSON.stringify({ ...payload, paymentStatus: 'PAID_FULL', shippingStatus: 'DONE' }),
  });
  const week = await api('/api/dashboard/revenue?mode=week&period=2026-12-30');
  assert.equal(week.status, 200);
  assert.equal(week.body.buckets.length, 7);
  assert.equal(week.body.buckets[0].label, 'T2');
  assert.equal(week.body.buckets[6].label, 'CN');
  assert.equal(week.body.totalRevenue, 450000);
  assert.equal(week.body.buckets.find((b: any) => b.date === '2026-12-28').revenue, 450000);

  const month = await api('/api/dashboard/revenue?mode=month&period=2026');
  assert.equal(month.body.buckets.length, 12);
  assert.equal(month.body.buckets[11].revenue, 450000);

  const year = await api('/api/dashboard/revenue?mode=year');
  assert.equal(year.body.buckets.length, 1);
  assert.equal(year.body.buckets[0].revenue, 450000);

  const csv = await api('/api/orders/export');
  assert.equal(csv.status, 200);
  assert.ok(String(csv.body).includes('DH-T1'));
});
