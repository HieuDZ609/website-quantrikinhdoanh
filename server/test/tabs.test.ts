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
  const login = await fetch(`${base}/api/auth/login`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'admin1234' }),
  });
  cookie = login.headers.get('set-cookie')!.split(';')[0];
});

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await db.close();
});

async function api(path: string, init: RequestInit = {}) {
  const res = await fetch(`${base}${path}`, {
    ...init,
    headers: { 'content-type': 'application/json', cookie, ...init.headers },
  });
  const text = await res.text();
  try { return { status: res.status, body: JSON.parse(text) }; }
  catch { return { status: res.status, body: text }; }
}

test('mã tự sinh không tái sử dụng sau khi xóa mềm', async () => {
  const c1 = await api('/api/customers/next-code');
  assert.equal(c1.body.code, 'KH-0001');
  const created = await api('/api/customers', { method: 'POST', body: JSON.stringify({ code: 'KH-0001', name: 'A' }) });
  await api(`/api/customers/${created.body.id}`, { method: 'DELETE' });
  const c2 = await api('/api/customers/next-code');
  assert.equal(c2.body.code, 'KH-0002');
});

test('bộ lọc gộp & tab hoàn thành / bị xóa / chỉ doanh thu', async () => {
  const cust = await api('/api/customers', { method: 'POST', body: JSON.stringify({ code: 'KH-0099', name: 'Khách 99' }) });
  const collab = await api('/api/collaborators', { method: 'POST', body: JSON.stringify({ code: 'CTV-0099', name: 'CTV 99', commissionRate: 10 }) });
  const payload = {
    code: 'DH-20260101-0001', customerId: cust.body.id, orderDate: '2026-01-01',
    collaboratorId: collab.body.id, discountAmount: 0, discountNote: '', paymentStatus: 'PAID_FULL',
    shippingStatus: 'DONE', note: '', items: [{ productName: 'Áo', quantity: 1, unitPrice: 100000 }],
  };
  const order = await api('/api/orders', { method: 'POST', body: JSON.stringify(payload) });
  assert.equal(order.status, 201);
  assert.ok(order.body.completed_at, 'phải ghi nhận completed_at khi đủ điều kiện');

  // Mới hoàn thành < 1 ngày -> vẫn ở tab active, chưa sang tab completed
  assert.equal((await api('/api/orders?tab=active')).body.length, 1);
  assert.equal((await api('/api/orders?tab=completed')).body.length, 0);

  // Giả lập đã hoàn thành cách đây 2 ngày
  await db.query("UPDATE orders SET completed_at = now() - interval '2 days' WHERE id = $1", [order.body.id]);
  assert.equal((await api('/api/orders?tab=active')).body.length, 0);
  assert.equal((await api('/api/orders?tab=completed')).body.length, 1);
  // Khi chọn "chỉ đơn có doanh thu" thì vẫn hiện tất cả dù đã sang tab hoàn thành
  assert.equal((await api('/api/orders?tab=active&hasRevenue=true')).body.length, 1);
  assert.equal((await api('/api/orders?tab=completed&hasRevenue=true')).body.length, 1);

  // Bộ lọc gộp
  assert.equal((await api('/api/orders?paymentStatus=NOT_PAID_FULL')).body.length, 0);
  assert.equal((await api('/api/orders?shippingStatus=NOT_DONE')).body.length, 0);
  await api(`/api/orders/${order.body.id}`, { method: 'PUT', body: JSON.stringify({ ...payload, paymentStatus: 'DEPOSIT_30', shippingStatus: 'SHIPPING' }) });
  assert.equal((await api('/api/orders?paymentStatus=NOT_PAID_FULL')).body.length, 1);
  assert.equal((await api('/api/orders?shippingStatus=NOT_DONE')).body.length, 1);
  const edited = await api(`/api/orders/${order.body.id}`);
  assert.equal(edited.body.completed_at, null, 'mất điều kiện thì xóa completed_at');

  // Xóa mềm -> sang tab bị xóa, khôi phục lại
  await api(`/api/orders/${order.body.id}`, { method: 'DELETE' });
  assert.equal((await api('/api/orders?tab=deleted')).body.length, 1);
  const next = await api('/api/orders/next-code');
  const today = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  assert.equal(next.body.code, `DH-${today}-0001`);
  const restored = await api(`/api/orders/${order.body.id}/restore`, { method: 'POST' });
  assert.equal(restored.status, 200);
  assert.equal((await api('/api/orders?tab=active')).body.length, 1);
});
