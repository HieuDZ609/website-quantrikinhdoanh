export interface Customer {
  id: number; code: string; name: string; address: string; phone: string; note: string;
  order_count?: number; created_at?: string;
}
export interface Collaborator {
  id: number; code: string; name: string; commission_rate: number; is_boss: boolean; active: boolean;
  order_count?: number; total_revenue?: number;
}
export interface OrderItem {
  id?: number; order_id?: number; product_name: string; quantity: number; unit_price: number; line_total?: number;
}
export interface Order {
  id: number; code: string; customer_id: number; customer_code: string; customer_name: string;
  order_date: string; collaborator_id: number; collaborator_code: string; collaborator_name: string;
  collaborator_is_boss: boolean; commission_rate_snapshot: number;
  discount_amount: number; discount_note: string; subtotal_amount: number; total_amount: number;
  payment_status: string; shipping_status: string; revenue: number | null; note: string;
  items: OrderItem[]; logs?: Array<{ id: number; action: string; created_at: string }>;
}
export interface DashboardSummary {
  totalRevenue: number; eligibleOrders: number; totalOrders: number;
  pendingShipping: number; pendingPayment: number; customersCount: number; collaboratorsCount: number;
  totalExpenses?: number; expensesCount?: number;
  revenueByCollaborator: Array<{
    id: number; code: string; name: string; commissionRate: number; isBoss: boolean;
    revenue: number; orderCount: number; commission: number;
  }>;
  recentOrders: Array<{
    id: number; code: string; order_date: string; total_amount: number; revenue: number | null;
    payment_status: string; shipping_status: string; customer_code: string; customer_name: string; collaborator_name: string;
  }>;
}
export interface RevenueBucket {
  key: string; label: string; date?: string; revenue: number; orderCount: number; totalAmount: number; commission: number;
}
export interface CustomerDetail extends Customer {
  orders: Array<{
    id: number; code: string; order_date: string; total_amount: number; revenue: number | null;
    payment_status: string; shipping_status: string;
  }>;
}
export interface Expense {
  id: number;
  code: string;
  expense_date: string;
  category: string;
  title: string;
  amount: number;
  payee: string;
  order_id: number | null;
  order_code: string | null;
  note: string;
  created_at?: string;
}

export interface RevenueReport {
  mode: 'week' | 'month' | 'year'; period: string; rangeLabel: string;
  totalRevenue: number; totalOrders: number; buckets: RevenueBucket[];
}
