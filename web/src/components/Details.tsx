import { useQuery } from '@tanstack/react-query';
import { Pencil } from 'lucide-react';
import { api } from '../lib/api';
import { displayDate, paymentMeta, shippingMeta, vnd } from '../lib/format';
import type { CustomerDetail, Order, OrderItem } from '../lib/types';
import { Badge, EmptyState, Modal } from './Ui';

const roundVnd = (n: number) => Math.round(n + Number.EPSILON);

export function CustomerDetailModal({
  customerId, onClose, onOpenOrder,
}: { customerId: number; onClose: () => void; onOpenOrder: (orderId: number) => void }) {
  const detail = useQuery({
    queryKey: ['customer-detail', customerId],
    queryFn: () => api<CustomerDetail>(`/customers/${customerId}`),
  });
  const c = detail.data;
  return (
    <Modal title={c ? `Chi tiết khách ${c.code}` : 'Chi tiết khách hàng'} onClose={onClose}>
      {detail.isLoading ? <EmptyState text="Đang tải…" /> : !c ? <EmptyState text="Không tìm thấy khách hàng." /> : (
        <>
          <div className="form-grid" style={{ marginBottom: 16 }}>
            <div><div className="cell-sub">Mã khách hàng</div><div className="cell-main mono">{c.code}</div></div>
            <div><div className="cell-sub">Tên khách hàng</div><div className="cell-main">{c.name}</div></div>
            <div><div className="cell-sub">Số điện thoại</div><div className="cell-main">{c.phone || '—'}</div></div>
            <div><div className="cell-sub">Địa chỉ</div><div className="cell-main">{c.address || '—'}</div></div>
            <div className="full"><div className="cell-sub">Note</div><div className="cell-main">{c.note || '—'}</div></div>
          </div>
          <div style={{ fontSize: 13, fontWeight: 800, marginBottom: 8 }}>Đơn hàng của khách ({c.orders.length})</div>
          {c.orders.length === 0 ? <EmptyState text="Khách này chưa có đơn hàng nào." /> : (
            <div className="table-wrap">
              <table className="data">
                <thead><tr><th>Mã đơn</th><th>Ngày đặt</th><th>Trạng thái</th><th className="num">Thành tiền</th><th className="num">Doanh thu</th></tr></thead>
                <tbody>
                  {c.orders.map((o) => (
                    <tr key={o.id} style={{ cursor: 'pointer' }} onClick={() => onOpenOrder(o.id)}>
                      <td className="cell-main mono" style={{ color: 'var(--accent-strong)' }}>{o.code}</td>
                      <td>{displayDate(o.order_date)}</td>
                      <td><div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                        <Badge label={paymentMeta(o.payment_status).label} tone={paymentMeta(o.payment_status).badge} />
                        <Badge label={shippingMeta(o.shipping_status).label} tone={shippingMeta(o.shipping_status).badge} />
                      </div></td>
                      <td className="num">{vnd(o.total_amount)}</td>
                      <td className={`num ${o.revenue !== null ? 'revenue-cell' : 'muted'}`}>{vnd(o.revenue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="form-actions"><button className="btn" onClick={onClose}>Đóng</button></div>
        </>
      )}
    </Modal>
  );
}

export function OrderDetailModal({
  orderId, order: initialOrder, onClose, onEdit, onOpenCustomer,
}: {
  orderId?: number; order?: Order; onClose: () => void;
  onEdit?: (order: Order) => void; onOpenCustomer?: (customerId: number) => void;
}) {
  const fetched = useQuery({
    queryKey: ['order-detail', orderId],
    queryFn: () => api<Order>(`/orders/${orderId}`),
    enabled: orderId !== undefined && !initialOrder,
  });
  const order = initialOrder ?? fetched.data;
  return (
    <Modal title={order ? `Chi tiết đơn ${order.code}` : 'Chi tiết đơn hàng'} onClose={onClose}>
      {fetched.isLoading && !order ? <EmptyState text="Đang tải…" /> : !order ? <EmptyState text="Không tìm thấy đơn hàng." /> : (
        <>
          <div className="form-grid" style={{ marginBottom: 16 }}>
            <div>
              <div className="cell-sub">Khách hàng</div>
              <button
                type="button" className="btn btn-ghost btn-sm link-cell" style={{ padding: '2px 0', fontWeight: 800, color: 'var(--accent-strong)' }}
                onClick={() => onOpenCustomer?.(order.customer_id)}
                title="Xem chi tiết khách hàng"
              >
                {order.customer_name} <span className="mono muted">({order.customer_code})</span>
              </button>
            </div>
            <div><div className="cell-sub">Ngày đặt</div><div className="cell-main">{displayDate(order.order_date)}</div></div>
            <div><div className="cell-sub">Người ghi</div><div className="cell-main">{order.collaborator_name} · {order.commission_rate_snapshot}% hoa hồng</div></div>
            <div><div className="cell-sub">Trạng thái</div><div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
              <Badge label={paymentMeta(order.payment_status).label} tone={paymentMeta(order.payment_status).badge} />
              <Badge label={shippingMeta(order.shipping_status).label} tone={shippingMeta(order.shipping_status).badge} />
            </div></div>
          </div>

          <div className="table-wrap">
            <table className="data">
              <thead><tr><th>Sản phẩm</th><th className="num">Số lượng</th><th className="num">Đơn giá</th><th className="num">Thành tiền</th></tr></thead>
              <tbody>
                {order.items.map((it: OrderItem, i) => (
                  <tr key={it.id ?? i}>
                    <td className="cell-main">{it.product_name}</td>
                    <td className="num">{it.quantity}</td>
                    <td className="num">{vnd(it.unit_price)}</td>
                    <td className="num">{vnd(roundVnd(it.quantity * it.unit_price))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="totals-box">
            <div className="total-line"><span className="muted">Tổng tiền hàng</span><span>{vnd(order.subtotal_amount)}</span></div>
            <div className="total-line"><span className="muted">Ưu đãi {order.discount_note ? `(${order.discount_note})` : ''}</span><span>− {vnd(order.discount_amount)}</span></div>
            <div className="total-line grand"><span>Thành tiền</span><span>{vnd(order.total_amount)}</span></div>
            <div className={`total-line ${order.revenue !== null ? 'revenue-cell' : 'muted'}`} style={{ fontWeight: 800 }}>
              <span>Doanh thu {order.revenue === null ? '(chưa đủ điều kiện)' : `(sau ${order.commission_rate_snapshot}% hoa hồng)`}</span>
              <span>{vnd(order.revenue)}</span>
            </div>
          </div>
          {order.note && <div style={{ marginTop: 12, fontSize: 13 }}><span className="muted">Note: </span>{order.note}</div>}
          <div className="form-actions">
            <button className="btn" onClick={onClose}>Đóng</button>
            {onEdit && <button className="btn btn-primary" onClick={() => onEdit(order)}><Pencil size={14} /> Sửa đơn</button>}
          </div>
        </>
      )}
    </Modal>
  );
}
