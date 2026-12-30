import assert from 'node:assert/strict';
import { test } from 'node:test';
import { calculateOrderMoney, isRevenueEligible } from '../src/lib/money.js';

test('tính Thành tiền = tổng tiền hàng - ưu đãi', () => {
  const m = calculateOrderMoney(
    [{ productName: 'Áo', quantity: 2, unitPrice: 300000 }, { productName: 'Quần', quantity: 1, unitPrice: 500000 }],
    100000, 10, 'PAID_FULL', 'DONE',
  );
  assert.equal(m.subtotal, 1100000);
  assert.equal(m.discount, 100000);
  assert.equal(m.total, 1000000);
  assert.equal(m.commission, 100000);
  assert.equal(m.revenue, 900000);
});

test('Boss hoa hồng 0% nhận đầy đủ Thành tiền', () => {
  const m = calculateOrderMoney([{ productName: 'Áo', quantity: 3, unitPrice: 250000 }], 0, 0, 'PAID_FULL', 'DONE');
  assert.equal(m.total, 750000);
  assert.equal(m.commission, 0);
  assert.equal(m.revenue, 750000);
});

test('doanh thu chỉ có giá trị khi PAID_FULL + DONE', () => {
  assert.equal(isRevenueEligible('PAID_FULL', 'DONE'), true);
  assert.equal(isRevenueEligible('PAID_FULL', 'DELIVERED'), false);
  assert.equal(isRevenueEligible('DEPOSIT_50', 'DONE'), false);
  const m = calculateOrderMoney([{ productName: 'Áo', quantity: 1, unitPrice: 100000 }], 0, 10, 'PAID_FULL', 'DELIVERED');
  assert.equal(m.revenue, null);
  assert.equal(m.revenueEligible, false);
});

test('ưu đãi vượt quá tổng tiền hàng thì Thành tiền = 0', () => {
  const m = calculateOrderMoney([{ productName: 'Áo', quantity: 1, unitPrice: 100000 }], 150000, 10, 'PAID_FULL', 'DONE');
  assert.equal(m.discount, 100000);
  assert.equal(m.total, 0);
  assert.equal(m.revenue, 0);
});

test('làm tròn đến đồng', () => {
  const m = calculateOrderMoney([{ productName: 'Áo', quantity: 3, unitPrice: 33333.33 }], 0, 10, 'PAID_FULL', 'DONE');
  assert.equal(m.subtotal, 100000);
  assert.equal(m.commission, 10000);
  assert.equal(m.revenue, 90000);
});
