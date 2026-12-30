export const vnd = (n: number | null | undefined): string =>
  n === null || n === undefined ? '—' : `${Math.round(n).toLocaleString('vi-VN')} ₫`;

export const shortVnd = (n: number): string => {
  if (Math.abs(n) >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(1).replace(/\.0$/, '')} tỷ`;
  if (Math.abs(n) >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')} triệu`;
  if (Math.abs(n) >= 1_000) return `${Math.round(n / 1_000)}k`;
  return String(n);
};

export const displayDate = (v: unknown): string => {
  if (!v) return '—';
  const s = String(v).slice(0, 10);
  const [y, m, d] = s.split('-');
  return d && m && y ? `${d}/${m}/${y}` : s;
};

export const todayIso = (): string => {
  const d = new Date();
  const tz = new Intl.DateTimeFormat('en-CA', {
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(d);
  return tz;
};

export const PAYMENT_OPTIONS = [
  { value: 'UNPAID', label: 'Chưa cọc', badge: 'badge-gray' },
  { value: 'DEPOSIT_30', label: 'Cọc 30%', badge: 'badge-amber' },
  { value: 'DEPOSIT_50', label: 'Cọc 50%', badge: 'badge-amber' },
  { value: 'PAID_FULL', label: 'Thanh toán full', badge: 'badge-green' },
] as const;

export const SHIPPING_OPTIONS = [
  { value: 'NOT_ORDERED', label: 'Chưa order', badge: 'badge-gray' },
  { value: 'ORDERED', label: 'Đã order', badge: 'badge-amber' },
  { value: 'SHIPPING', label: 'Đang vận chuyển', badge: 'badge-blue' },
  { value: 'DELIVERED', label: 'Đã nhận hàng', badge: 'badge-blue' },
  { value: 'DONE', label: 'Đã xong', badge: 'badge-green' },
] as const;

export const PAYMENT_FILTER_OPTIONS = [
  { value: 'NOT_PAID_FULL', label: 'Chưa thanh toán full (Chưa cọc, Cọc 30%, Cọc 50%)' },
  ...PAYMENT_OPTIONS,
] as const;

export const SHIPPING_FILTER_OPTIONS = [
  { value: 'NOT_DONE', label: 'Chưa xong (tất cả trừ Đã xong)' },
  ...SHIPPING_OPTIONS,
] as const;

export const EXPENSE_CATEGORIES = [
  { value: 'GOODS', label: 'Nhập hàng / Vốn hàng' },
  { value: 'SHIPPING', label: 'Vận chuyển / Ship' },
  { value: 'PACKAGING', label: 'Đóng gói / Vật tư' },
  { value: 'COMMISSION', label: 'Hoa hồng / Thưởng CTV' },
  { value: 'RENT', label: 'Thuê / Mặt bằng / Kho' },
  { value: 'SALARY', label: 'Lương / Nhân công' },
  { value: 'MARKETING', label: 'Quảng cáo / Marketing' },
  { value: 'UTILITY', label: 'Điện nước / Văn phòng' },
  { value: 'OTHER', label: 'Khác' },
] as const;

export const expenseCategoryLabel = (v: string) =>
  EXPENSE_CATEGORIES.find((o) => o.value === v)?.label ?? v;

export const paymentMeta = (v: string) => PAYMENT_OPTIONS.find((o) => o.value === v) ?? PAYMENT_OPTIONS[0];
export const shippingMeta = (v: string) => SHIPPING_OPTIONS.find((o) => o.value === v) ?? SHIPPING_OPTIONS[0];
