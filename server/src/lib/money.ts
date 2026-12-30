export type PaymentStatus = 'UNPAID' | 'DEPOSIT_30' | 'DEPOSIT_50' | 'PAID_FULL';
export type ShippingStatus = 'NOT_ORDERED' | 'ORDERED' | 'SHIPPING' | 'DELIVERED' | 'DONE';

export interface ItemInput {
  productName: string;
  quantity: number;
  unitPrice: number;
}

export interface MoneyBreakdown {
  subtotal: number;
  discount: number;
  total: number;
  commissionRate: number;
  commission: number;
  revenue: number | null;
  revenueEligible: boolean;
}

/** Làm tròn đến đồng (VND). */
export function roundVnd(value: number): number {
  return Math.round(value + Number.EPSILON);
}

export function isRevenueEligible(payment: PaymentStatus, shipping: ShippingStatus): boolean {
  return payment === 'PAID_FULL' && shipping === 'DONE';
}

/**
 * Tính toàn bộ các khoản tiền của đơn:
 *   Tổng tiền hàng = Σ (SL × Đơn giá)
 *   Thành tiền     = MAX(0, Tổng tiền hàng − Ưu đãi)
 *   Doanh thu      = Thành tiền − Hoa hồng CTV (chỉ khi PAID_FULL + DONE)
 */
export function calculateOrderMoney(
  items: ItemInput[],
  discountAmount: number,
  commissionRate: number,
  payment: PaymentStatus,
  shipping: ShippingStatus,
): MoneyBreakdown {
  const subtotal = items.reduce((sum, item) => sum + roundVnd(item.quantity * item.unitPrice), 0);
  const discount = Math.min(roundVnd(Math.max(0, discountAmount)), subtotal);
  const total = Math.max(0, subtotal - discount);
  const commission = roundVnd((total * commissionRate) / 100);
  const revenueEligible = isRevenueEligible(payment, shipping);
  return {
    subtotal,
    discount,
    total,
    commissionRate,
    commission,
    revenue: revenueEligible ? total - commission : null,
    revenueEligible,
  };
}
