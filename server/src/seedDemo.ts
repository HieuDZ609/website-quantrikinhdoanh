import type { Db } from './db.js';
import { calculateOrderMoney, type PaymentStatus, type ShippingStatus } from './lib/money.js';

/** Dữ liệu mẫu để xem biểu đồ & giao diện (chỉ chạy khi SEED_DEMO=true). */
export async function seedDemo(db: Db): Promise<void> {
  const existing = await db.query<{ cnt: number }>('SELECT count(*)::int AS cnt FROM orders');
  if (!existing.rows[0] || Number(existing.rows[0].cnt) === 0) {

  const collaborators = [
    { code: 'CTV-A', name: 'CTV An', rate: 10 },
    { code: 'CTV-B', name: 'CTV Bình', rate: 7 },
    { code: 'BOSS', name: 'Boss', rate: 0 },
  ];
  const collabIds: Record<string, { id: number; rate: number }> = {};
  for (const c of collaborators) {
    const existingC = await db.query<{ id: number }>('SELECT id FROM collaborators WHERE code = $1', [c.code]);
    if (existingC.rows.length > 0) {
      collabIds[c.code] = { id: Number(existingC.rows[0].id), rate: c.rate };
    } else {
      const res = await db.query<{ id: number }>(
        `INSERT INTO collaborators (code, name, commission_rate, is_boss, active) VALUES ($1,$2,$3,$4,true) RETURNING id`,
        [c.code, c.name, c.rate, c.code === 'BOSS'],
      );
      collabIds[c.code] = { id: Number(res.rows[0].id), rate: c.rate };
    }
  }

  const customers = [
    { code: 'KH-0001', name: 'Nguyễn Văn Minh', address: '12 Nguyễn Huệ, Q.1, TP.HCM', phone: '0901234567', note: 'Khách quen' },
    { code: 'KH-0002', name: 'Trần Thị Hoa', address: '45 Lê Lợi, Q.3, TP.HCM', phone: '0912345678', note: '' },
    { code: 'KH-0003', name: 'Lê Đức Anh', address: '88 Cách Mạng Tháng 8, Q.10', phone: '0923456789', note: 'Giao giờ hành chính' },
    { code: 'KH-0004', name: 'Phạm Thu Cúc', address: '7 Trần Hưng Đạo, Q.5', phone: '0934567890', note: '' },
  ];
  const customerIds: number[] = [];
  for (const c of customers) {
    const res = await db.query<{ id: number }>(
      `INSERT INTO customers (code, name, address, phone, note) VALUES ($1,$2,$3,$4,$5) RETURNING id`,
      [c.code, c.name, c.address, c.phone, c.note],
    );
    customerIds.push(Number(res.rows[0].id));
  }

  const products: Array<[string, number]> = [
    ['Áo thun cotton', 220000], ['Quần jeans nam', 450000], ['Váy linen', 380000],
    ['Áo khoác nhẹ', 590000], ['Túi canvas', 160000], ['Mũ lưỡi trai', 95000],
  ];
  const statuses: Array<[PaymentStatus, ShippingStatus]> = [
    ['PAID_FULL', 'DONE'], ['PAID_FULL', 'DONE'], ['DEPOSIT_50', 'SHIPPING'],
    ['PAID_FULL', 'DELIVERED'], ['DEPOSIT_30', 'ORDERED'], ['UNPAID', 'NOT_ORDERED'],
  ];
  const collabCodes = ['CTV-A', 'CTV-B', 'BOSS'];

  // Phân bố đơn trong 2 năm gần đây để biểu đồ tuần / tháng / năm đều có dữ liệu
  const dates: string[] = [];
  const now = new Date();
  for (let i = 0; i < 24; i++) {
    const d = new Date(now);
    d.setDate(d.getDate() - i * 9);
    dates.push(d.toISOString().slice(0, 10));
  }
  for (let m = 0; m < 12; m++) {
    const d = new Date(now.getFullYear() - 1, m, 10 + (m % 15));
    dates.push(d.toISOString().slice(0, 10));
  }
  // Thêm vài đơn trong tuần hiện tại (T2..CN)
  const monday = new Date(now);
  monday.setDate(now.getDate() - ((now.getDay() + 6) % 7));
  for (let i = 0; i < 5; i++) {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    if (d <= now) dates.push(d.toISOString().slice(0, 10));
  }

  let seq = 1;
  for (const date of dates) {
    const [payment, shipping] = statuses[seq % statuses.length];
    const collabCode = collabCodes[seq % collabCodes.length];
    const collab = collabIds[collabCode];
    const customerId = customerIds[seq % customerIds.length];
    const items = Array.from({ length: 1 + (seq % 3) }, (_, i) => {
      const [productName, unitPrice] = products[(seq + i) % products.length];
      return { productName, quantity: 1 + ((seq + i) % 3), unitPrice };
    });
    const discount = seq % 4 === 0 ? 50000 : 0;
    const money = calculateOrderMoney(items, discount, collab.rate, payment, shipping);
    const code = `DH-${date.replace(/-/g, '')}-${String(seq).padStart(4, '0')}`;

    const orderRes = await db.query<{ id: number }>(
      `INSERT INTO orders (
         code, customer_id, order_date, collaborator_id, commission_rate_snapshot,
         discount_amount, discount_note, subtotal_amount, total_amount,
         payment_status, shipping_status, revenue, completed_at, note
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::payment_status,$11::shipping_status,$12,$13,$14) RETURNING id`,
      [code, customerId, date, collab.id, collab.rate, money.discount,
        discount ? 'Ưu đãi khách thân thiết' : '', money.subtotal, money.total,
        payment, shipping, money.revenue,
        money.revenueEligible ? new Date(`${date}T10:00:00.000Z`).toISOString() : null,
        seq % 3 === 0 ? 'Giao buổi chiều' : ''],
    );
    const orderId = Number(orderRes.rows[0].id);
    for (const item of items) {
      await db.query(
        `INSERT INTO order_items (order_id, product_name, quantity, unit_price, line_total) VALUES ($1,$2,$3,$4,$5)`,
        [orderId, item.productName, item.quantity, item.unitPrice, Math.round(item.quantity * item.unitPrice)],
      );
    }
    seq++;
  }
  console.log(`✨ Đã tạo ${seq - 1} đơn mẫu để xem biểu đồ.`);
  }

  // Dữ liệu chi tiêu mẫu (theo dõi riêng, không trừ vào doanh thu)
  const existingExpenses = await db.query<{ cnt: number }>('SELECT count(*)::int AS cnt FROM expenses');
  if (!existingExpenses.rows[0] || Number(existingExpenses.rows[0].cnt) === 0) {
    const sampleOrders = await db.query<{ id: number }>('SELECT id FROM orders ORDER BY id DESC LIMIT 3');
    const orderIds = sampleOrders.rows.map((r) => Number(r.id));
    const samples: Array<[number, string, string, number, string, number | null, string]> = [
      [0, 'GOODS', 'Nhập lô áo thun cotton & quần jeans', 4200000, 'Công ty May Sài Gòn', null, 'Đơn hàng tháng'],
      [2, 'SHIPPING', 'Phí ship đơn khách Q.1', 35000, 'GHTK', orderIds[0] ?? null, ''],
      [4, 'PACKAGING', 'Túi zip, hộp carton & băng keo', 680000, 'Cửa hàng Vật tư Packing', null, ''],
      [7, 'MARKETING', 'Chạy quảng cáo Facebook', 1500000, 'Meta Ads', null, 'Chiến dịch cuối tháng'],
      [11, 'SHIPPING', 'Phí giao hàng nhanh nội thành', 120000, 'GrabExpress', orderIds[1] ?? null, 'Giao 4 đơn'],
      [15, 'RENT', 'Thuê kho nhỏ Q.12', 2500000, 'Chủ kho Nguyễn Anh', null, 'Tháng hiện tại'],
      [19, 'GOODS', 'Nhập vải linen & phụ liệu', 3150000, 'Chợ vải Tân Định', null, ''],
      [23, 'SALARY', 'Thù lao đóng gói buổi tối', 600000, 'Chị Lan', null, ''],
      [28, 'UTILITY', 'Điện nước & internet văn phòng', 520000, 'EVN / FPT', null, ''],
      [35, 'COMMISSION', 'Thưởng thêm CTV An tuần trước', 300000, 'CTV An', null, 'Ngoài hoa hồng đã trừ trên đơn'],
      [45, 'GOODS', 'Nhập mũ lưỡi trai & túi canvas', 1900000, 'Xưởng Phú Nhuận', null, ''],
      [60, 'OTHER', 'Sửa bàn cân & dụng cụ đóng gói', 240000, 'Thợ sửa Local', null, ''],
    ];
    const today = new Date();
    let n = 1;
    for (const [daysAgo, category, title, amount, payee, orderId, note] of samples) {
      const d = new Date(today);
      d.setDate(d.getDate() - daysAgo);
      const date = d.toISOString().slice(0, 10);
      const code = `CP-${date.replace(/-/g, '')}-${String(n).padStart(4, '0')}`;
      await db.query(
        `INSERT INTO expenses (code, expense_date, category, title, amount, payee, order_id, note)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [code, date, category, title, amount, payee, orderId, note],
      );
      n++;
    }
    console.log(`✨ Đã tạo ${samples.length} khoản chi mẫu.`);
  }
}
