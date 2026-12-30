import { z } from 'zod';

export const paymentStatuses = ['UNPAID', 'DEPOSIT_30', 'DEPOSIT_50', 'PAID_FULL'] as const;
export const shippingStatuses = ['NOT_ORDERED', 'ORDERED', 'SHIPPING', 'DELIVERED', 'DONE'] as const;
export const expenseCategories = [
  'GOODS', 'SHIPPING', 'PACKAGING', 'COMMISSION', 'RENT', 'SALARY', 'MARKETING', 'UTILITY', 'OTHER',
] as const;
export type ExpenseCategory = (typeof expenseCategories)[number];

const id = z.coerce.number().int().positive();
const optionalText = (max: number) => z.string().max(max).trim().optional().default('');

export const loginSchema = z.object({
  username: z.string().trim().min(1).max(120),
  password: z.string().min(1).max(200),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(6).max(200),
});

export const customerSchema = z.object({
  code: z.string().trim().min(1).max(32),
  name: z.string().trim().min(1).max(255),
  address: optionalText(1000),
  phone: optionalText(32),
  note: optionalText(4000),
});

export const collaboratorSchema = z.object({
  code: z.string().trim().min(1).max(32),
  name: z.string().trim().min(1).max(255),
  commissionRate: z.coerce.number().min(0).max(100),
  active: z.boolean().optional().default(true),
});

export const orderItemSchema = z.object({
  productName: z.string().trim().min(1).max(255),
  quantity: z.coerce.number().positive().max(1_000_000),
  unitPrice: z.coerce.number().min(0).max(10_000_000_000),
});

export const orderSchema = z.object({
  code: z.string().trim().min(1).max(32),
  customerId: id,
  orderDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày không hợp lệ (YYYY-MM-DD)'),
  collaboratorId: id,
  discountAmount: z.coerce.number().min(0).default(0),
  discountNote: optionalText(1000),
  paymentStatus: z.enum(paymentStatuses),
  shippingStatus: z.enum(shippingStatuses),
  note: optionalText(4000),
  items: z.array(orderItemSchema).min(1, 'Đơn phải có ít nhất 1 sản phẩm').max(200),
});

export const expenseSchema = z.object({
  code: z.string().trim().min(1).max(32),
  expenseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày không hợp lệ (YYYY-MM-DD)'),
  category: z.enum(expenseCategories),
  title: z.string().trim().min(1, 'Vui lòng nhập nội dung chi tiêu').max(255),
  amount: z.coerce.number().min(0, 'Số tiền không được âm').max(10_000_000_000),
  payee: optionalText(255),
  orderId: z.union([id, z.literal(''), z.null()]).optional().transform((v) => (v === '' || v === null ? null : v ?? null)),
  note: optionalText(4000),
});
