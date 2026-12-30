import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Download, Eye, FilePlus2, Pencil, Plus, RotateCcw, Search, Trash2, X, UserPlus,
} from 'lucide-react';
import { api, qs } from '../lib/api';
import {
  displayDate, PAYMENT_FILTER_OPTIONS, PAYMENT_OPTIONS, paymentMeta,
  SHIPPING_FILTER_OPTIONS, SHIPPING_OPTIONS, shippingMeta, todayIso, vnd,
} from '../lib/format';
import type { Collaborator, Customer, Order } from '../lib/types';
import { Badge, ConfirmDialog, EmptyState, Modal, useToast } from '../components/Ui';
import { CustomerDetailModal, OrderDetailModal } from '../components/Details';

type Tab = 'active' | 'completed' | 'deleted';
type Filters = {
  tab: Tab; q: string; customerId: string; collaboratorId: string;
  paymentStatus: string; shippingStatus: string; from: string; to: string; hasRevenue: string;
};

type OrderDraft = {
  code: string; customerId: string; orderDate: string; collaboratorId: string;
  discountAmount: string; discountNote: string; paymentStatus: string;
  shippingStatus: string; note: string; items: Array<{ productName: string; quantity: string; unitPrice: string }>;
};

const DEFAULT_FILTERS: Filters = {
  tab: 'active', q: '', customerId: '', collaboratorId: '', paymentStatus: '',
  shippingStatus: '', from: '', to: '', hasRevenue: '',
};

function fromParams(sp: URLSearchParams): Filters {
  const tab = sp.get('tab');
  return {
    tab: tab === 'completed' || tab === 'deleted' ? tab : 'active',
    q: sp.get('q') ?? '',
    customerId: sp.get('customerId') ?? '',
    collaboratorId: sp.get('collaboratorId') ?? '',
    paymentStatus: sp.get('paymentStatus') ?? '',
    shippingStatus: sp.get('shippingStatus') ?? '',
    from: sp.get('from') ?? '',
    to: sp.get('to') ?? '',
    hasRevenue: sp.get('hasRevenue') ?? '',
  };
}

function toParams(f: Filters): URLSearchParams {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) {
    if (v && !(k === 'tab' && v === 'active')) sp.set(k, v);
  }
  return sp;
}

const emptyDraft = (code = '', customerId = '', collaboratorId = '', orderDate = todayIso()): OrderDraft => ({
  code, customerId, orderDate, collaboratorId,
  discountAmount: '0', discountNote: '', paymentStatus: 'UNPAID', shippingStatus: 'NOT_ORDERED',
  note: '', items: [{ productName: '', quantity: '1', unitPrice: '0' }],
});

function roundVnd(n: number) { return Math.round(n + Number.EPSILON); }

export function Orders() {
  const qc = useQueryClient();
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const [filters, setFilters] = useState<Filters>(() => fromParams(searchParams));
  useEffect(() => { setFilters(fromParams(searchParams)); }, [searchParams]);

  const [editing, setEditing] = useState<Order | 'new' | null>(null);
  const [detailOrderId, setDetailOrderId] = useState<number | null>(null);
  const [detailOrder, setDetailOrder] = useState<Order | null>(null);
  const [customerDetailId, setCustomerDetailId] = useState<number | null>(null);
  const [deleting, setDeleting] = useState<Order | null>(null);

  const customers = useQuery({ queryKey: ['customers'], queryFn: () => api<Customer[]>('/customers') });
  const collaborators = useQuery({ queryKey: ['collaborators'], queryFn: () => api<Collaborator[]>('/collaborators') });
  const counts = useQuery({ queryKey: ['order-counts'], queryFn: () => api<{ active: number; completed: number; deleted: number }>('/orders/counts') });
  const orders = useQuery({
    queryKey: ['orders', filters],
    queryFn: () => api<Order[]>(`/orders${qs(filters)}`),
  });

  const remove = useMutation({
    mutationFn: (id: number) => api(`/orders/${id}`, { method: 'DELETE' }),
    onSuccess: () => { toast('Đã xóa đơn hàng'); qc.invalidateQueries(); },
    onError: (e: any) => toast(e.message, true),
  });
  const restore = useMutation({
    mutationFn: (id: number) => api(`/orders/${id}/restore`, { method: 'POST' }),
    onSuccess: () => { toast('Đã khôi phục đơn hàng'); qc.invalidateQueries(); },
    onError: (e: any) => toast(e.message, true),
  });

  const updateFilters = (patch: Partial<Filters>) => {
    setFilters((f) => {
      const next = { ...f, ...patch };
      setSearchParams(toParams(next), { replace: true });
      return next;
    });
  };
  const filterSelect = (key: keyof Filters, value: string) => {
    // Bật "Chỉ đơn có doanh thu" -> hiện tất cả đơn có doanh thu, bỏ lọc trạng thái còn dính (từ KPI)
    if (key === 'hasRevenue' && value === 'true') {
      updateFilters({ hasRevenue: 'true', paymentStatus: '', shippingStatus: '' });
      return;
    }
    updateFilters({ [key]: value } as Partial<Filters>);
  };

  const tabs: Array<{ id: Tab; label: string; count?: number }> = [
    { id: 'active', label: 'Đơn hàng', count: counts.data?.active },
    { id: 'completed', label: 'Đã hoàn thành', count: counts.data?.completed },
    { id: 'deleted', label: 'Đơn hàng bị xóa', count: counts.data?.deleted },
  ];

  return (
    <div className="section-gap">
      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Danh sách đơn hàng</h2>
            <div className="card-sub">
              {orders.data?.length ?? 0} đơn · Đơn Đã xong + Thanh toán full tự chuyển sang tab «Đã hoàn thành» sau 1 ngày
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <a className="btn" href={`/api/orders/export${qs(filters)}`} download="don-hang.csv"><Download size={15} /> Xuất CSV</a>
            {filters.tab !== 'deleted' && (
              <button className="btn btn-primary" onClick={() => setEditing('new')}><FilePlus2 size={16} /> Thêm đơn</button>
            )}
          </div>
        </div>

        <div className="tabs" style={{ marginBottom: 14 }}>
          {tabs.map((t) => (
            <button key={t.id} className={`tab ${filters.tab === t.id ? 'active' : ''}`} onClick={() => filterSelect('tab', t.id)}>
              {t.label} {t.count !== undefined && <span className="tab-count">{t.count}</span>}
            </button>
          ))}
        </div>

        <div className="filter-bar" style={{ marginBottom: 16 }}>
          <div style={{ position: 'relative', flex: '1 1 220px' }}>
            <Search size={15} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
            <input className="input search" style={{ paddingLeft: 36 }} placeholder="Tìm mã đơn, khách, sản phẩm…"
              value={filters.q} onChange={(e) => filterSelect('q', e.target.value)} />
          </div>
          <select className="input" value={filters.customerId} onChange={(e) => filterSelect('customerId', e.target.value)}>
            <option value="">Tất cả khách</option>
            {(customers.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}
          </select>
          <select className="input" value={filters.collaboratorId} onChange={(e) => filterSelect('collaboratorId', e.target.value)}>
            <option value="">Tất cả người ghi</option>
            {(collaborators.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <select className="input" value={filters.paymentStatus} onChange={(e) => filterSelect('paymentStatus', e.target.value)}>
            <option value="">Tình trạng thanh toán</option>
            {PAYMENT_FILTER_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          <select className="input" value={filters.shippingStatus} onChange={(e) => filterSelect('shippingStatus', e.target.value)}>
            <option value="">Tình trạng vận chuyển</option>
            {SHIPPING_FILTER_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          <input className="input" type="date" value={filters.from} onChange={(e) => filterSelect('from', e.target.value)} title="Từ ngày" />
          <input className="input" type="date" value={filters.to} onChange={(e) => filterSelect('to', e.target.value)} title="Đến ngày" />
          <select className="input" value={filters.hasRevenue} onChange={(e) => filterSelect('hasRevenue', e.target.value)}>
            <option value="">Mọi đơn</option>
            <option value="true">Chỉ đơn có doanh thu (tất cả)</option>
          </select>
          {(filters.q || filters.customerId || filters.collaboratorId || filters.paymentStatus || filters.shippingStatus || filters.from || filters.to || filters.hasRevenue) && (
            <button className="btn btn-sm btn-ghost" onClick={() => updateFilters({ ...DEFAULT_FILTERS, tab: filters.tab })}>Xóa lọc</button>
          )}
        </div>
        {filters.hasRevenue === 'true' && filters.tab !== 'deleted' && (
          <div className="card-sub" style={{ marginBottom: 12, padding: '8px 12px', borderRadius: 10, background: 'var(--accent-soft)' }}>
            ☀️ Đang bật «Chỉ đơn có doanh thu»: hiển thị tất cả đơn đủ điều kiện, không bị ẩn bởi mốc 1 ngày của tab «Đã hoàn thành».
          </div>
        )}

        {orders.isLoading ? <EmptyState text="Đang tải đơn hàng…" /> : !orders.data?.length ? (
          <EmptyState text={filters.tab === 'deleted' ? 'Chưa có đơn hàng bị xóa.' : 'Chưa có đơn hàng phù hợp bộ lọc.'} />
        ) : (
          <>
            <div className="table-wrap desktop-table">
              <table className="data">
                <thead>
                  <tr>
                    <th>Mã đơn</th><th>Khách hàng</th><th>Ngày đặt</th><th>Sản phẩm</th>
                    <th className="num">Ưu đãi</th><th className="num">Thành tiền</th>
                    <th>Người ghi</th><th>Thanh toán</th><th>Vận chuyển</th>
                    <th className="num">Doanh thu</th><th style={{ textAlign: 'right' }}>Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {orders.data.map((o) => (
                    <tr key={o.id}>
                      <td><div className="cell-main mono">{o.code}</div>{o.note && <div className="cell-sub">{o.note}</div>}</td>
                      <td>
                        <button className="link-cell" onClick={() => setCustomerDetailId(o.customer_id)} title="Xem chi tiết khách hàng">
                          <div className="cell-main">{o.customer_name}</div><div className="cell-sub mono">{o.customer_code}</div>
                        </button>
                      </td>
                      <td>{displayDate(o.order_date)}</td>
                      <td>
                        <div className="product-tags">
                          {o.items.slice(0, 3).map((it, i) => (
                            <span key={i} className="product-tag">{it.product_name} ×{it.quantity}</span>
                          ))}
                          {o.items.length > 3 && <span className="product-tag">+{o.items.length - 3}</span>}
                        </div>
                      </td>
                      <td className="num muted">{o.discount_amount ? vnd(o.discount_amount) : '—'}{o.discount_note && <div className="cell-sub">{o.discount_note}</div>}</td>
                      <td className="num">{vnd(o.total_amount)}</td>
                      <td><div className="cell-main">{o.collaborator_name}</div><div className="cell-sub">{o.commission_rate_snapshot}% hoa hồng</div></td>
                      <td><Badge label={paymentMeta(o.payment_status).label} tone={paymentMeta(o.payment_status).badge} /></td>
                      <td><Badge label={shippingMeta(o.shipping_status).label} tone={shippingMeta(o.shipping_status).badge} /></td>
                      <td className={`num ${o.revenue !== null ? 'revenue-cell' : 'muted'}`}>{vnd(o.revenue)}</td>
                      <td>
                        <div className="actions">
                          {filters.tab === 'deleted' ? (
                            <button className="btn btn-sm" title="Khôi phục đơn" onClick={() => restore.mutate(o.id)}><RotateCcw size={14} /> Khôi phục</button>
                          ) : (
                            <>
                              <button className="btn btn-sm icon-btn" title="Xem chi tiết" onClick={() => setDetailOrder(o)}><Eye size={15} /></button>
                              <button className="btn btn-sm icon-btn" title="Sửa" onClick={() => setEditing(o)}><Pencil size={15} /></button>
                              <button className="btn btn-sm icon-btn btn-danger" title="Xóa" onClick={() => setDeleting(o)}><Trash2 size={15} /></button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="orders-mobile-list">
              {orders.data.map((o) => (
                <div key={o.id} className="order-mobile-card">
                  <div className="order-mobile-top">
                    <div><div className="cell-main mono">{o.code}</div>
                      <button className="link-cell" onClick={() => setCustomerDetailId(o.customer_id)}>
                        <div className="cell-sub">{o.customer_code} · {o.customer_name}</div>
                      </button>
                    </div>
                    <div style={{ display: 'flex', gap: 4 }}>
                      {filters.tab === 'deleted' ? (
                        <button className="btn btn-sm" onClick={() => restore.mutate(o.id)}><RotateCcw size={14} /> Khôi phục</button>
                      ) : (
                        <>
                          <button className="btn btn-sm icon-btn" onClick={() => setDetailOrder(o)}><Eye size={14} /></button>
                          <button className="btn btn-sm icon-btn" onClick={() => setEditing(o)}><Pencil size={14} /></button>
                          <button className="btn btn-sm icon-btn btn-danger" onClick={() => setDeleting(o)}><Trash2 size={14} /></button>
                        </>
                      )}
                    </div>
                  </div>
                  <div className="order-mobile-row"><span className="muted">Ngày đặt</span><span>{displayDate(o.order_date)}</span></div>
                  <div className="order-mobile-row"><span className="muted">Sản phẩm</span><span>{o.items.map((i) => `${i.product_name} ×${i.quantity}`).join(', ')}</span></div>
                  <div className="order-mobile-row"><span className="muted">Người ghi</span><span>{o.collaborator_name} ({o.commission_rate_snapshot}%)</span></div>
                  <div className="order-mobile-row"><span className="muted">Thành tiền</span><b>{vnd(o.total_amount)}</b></div>
                  <div className="order-mobile-row" style={{ marginTop: 8, flexWrap: 'wrap', gap: 5 }}>
                    <Badge label={paymentMeta(o.payment_status).label} tone={paymentMeta(o.payment_status).badge} />
                    <Badge label={shippingMeta(o.shipping_status).label} tone={shippingMeta(o.shipping_status).badge} />
                  </div>
                  <div className="order-mobile-row"><span className="muted">Doanh thu</span><b className={o.revenue !== null ? 'revenue-cell' : 'muted'}>{vnd(o.revenue)}</b></div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {editing && (
        <OrderForm
          order={editing === 'new' ? null : editing}
          customers={customers.data ?? []}
          collaborators={collaborators.data ?? []}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); qc.invalidateQueries(); }}
          onCustomerCreated={() => qc.invalidateQueries({ queryKey: ['customers'] })}
        />
      )}
      {(detailOrder || detailOrderId !== null) && (
        <OrderDetailModal
          order={detailOrder ?? undefined}
          orderId={detailOrderId ?? undefined}
          onClose={() => { setDetailOrder(null); setDetailOrderId(null); }}
          onEdit={(o) => { setEditing(o); setDetailOrder(null); setDetailOrderId(null); }}
          onOpenCustomer={(id) => { setDetailOrder(null); setDetailOrderId(null); setCustomerDetailId(id); }}
        />
      )}
      {customerDetailId !== null && (
        <CustomerDetailModal
          customerId={customerDetailId}
          onClose={() => setCustomerDetailId(null)}
          onOpenOrder={(id) => { setCustomerDetailId(null); setDetailOrderId(id); }}
        />
      )}
      {deleting && (
        <ConfirmDialog
          title="Xóa đơn hàng"
          message={`Bạn có chắc muốn xóa đơn ${deleting.code}? Đơn sẽ chuyển sang mục «Đơn hàng bị xóa» và có thể khôi phục.`}
          onClose={() => setDeleting(null)}
          onConfirm={() => remove.mutateAsync(deleting.id)}
        />
      )}
    </div>
  );
}

/* ---------------- Form thêm / sửa đơn ---------------- */
function OrderForm({
  order, customers, collaborators, onClose, onSaved, onCustomerCreated,
}: {
  order: Order | null; customers: Customer[]; collaborators: Collaborator[];
  onClose: () => void; onSaved: () => void; onCustomerCreated: () => void;
}) {
  const toast = useToast();
  const [draft, setDraft] = useState<OrderDraft>(() => {
    if (order) {
      return {
        code: order.code, customerId: String(order.customer_id), orderDate: String(order.order_date).slice(0, 10),
        collaboratorId: String(order.collaborator_id), discountAmount: String(order.discount_amount),
        discountNote: order.discount_note || '', paymentStatus: order.payment_status,
        shippingStatus: order.shipping_status, note: order.note || '',
        items: order.items.map((i) => ({ productName: i.product_name, quantity: String(i.quantity), unitPrice: String(i.unit_price) })),
      };
    }
    return emptyDraft('', customers[0] ? String(customers[0].id) : '', collaborators[0] ? String(collaborators[0].id) : '');
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [quickAdd, setQuickAdd] = useState(false);

  const nextCode = useQuery({
    queryKey: ['next-order-code'],
    queryFn: () => api<{ code: string }>('/orders/next-code'),
    enabled: !order,
  });
  const nextCustomerCode = useQuery({
    queryKey: ['next-customer-code'],
    queryFn: () => api<{ code: string }>('/customers/next-code'),
    enabled: quickAdd,
  });
  const [quick, setQuick] = useState({ code: '', name: '', phone: '', address: '' });
  const [dateAuto, setDateAuto] = useState(!order);

  useEffect(() => {
    if (!order && nextCode.data?.code) {
      const code = nextCode.data.code;
      const d = code.match(/^DH-(\d{4})(\d{2})(\d{2})-/) ;
      setDraft((prev) => ({
        ...prev,
        code: prev.code || code,
        orderDate: dateAuto && d ? `${d[1]}-${d[2]}-${d[3]}` : prev.orderDate,
      }));
    }
  }, [nextCode.data, order, dateAuto]);
  useEffect(() => {
    if (quickAdd && nextCustomerCode.data?.code) {
      setQuick((q) => ({ ...q, code: q.code || nextCustomerCode.data!.code }));
    }
  }, [quickAdd, nextCustomerCode.data]);

  const selectedCollab = collaborators.find((c) => String(c.id) === draft.collaboratorId);
  const rate = selectedCollab?.commission_rate ?? 0;

  const calc = useMemo(() => {
    const subtotal = draft.items.reduce((s, it) => s + roundVnd(Number(it.quantity || 0) * Number(it.unitPrice || 0)), 0);
    const discount = Math.min(roundVnd(Math.max(0, Number(draft.discountAmount || 0))), subtotal);
    const total = Math.max(0, subtotal - discount);
    const commission = roundVnd((total * rate) / 100);
    const eligible = draft.paymentStatus === 'PAID_FULL' && draft.shippingStatus === 'DONE';
    return { subtotal, discount, total, commission, eligible, revenue: eligible ? total - commission : null };
  }, [draft.items, draft.discountAmount, draft.paymentStatus, draft.shippingStatus, rate]);

  const set = <K extends keyof OrderDraft>(key: K, value: OrderDraft[K]) => setDraft((d) => ({ ...d, [key]: value }));
  const setItem = (idx: number, key: keyof OrderDraft['items'][number], value: string) =>
    setDraft((d) => ({ ...d, items: d.items.map((it, i) => (i === idx ? { ...it, [key]: value } : it)) }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(''); setSaving(true);
    try {
      const payload = {
        code: draft.code || nextCode.data?.code || '',
        customerId: Number(draft.customerId),
        orderDate: draft.orderDate,
        collaboratorId: Number(draft.collaboratorId),
        discountAmount: Number(draft.discountAmount || 0),
        discountNote: draft.discountNote,
        paymentStatus: draft.paymentStatus,
        shippingStatus: draft.shippingStatus,
        note: draft.note,
        items: draft.items.map((it) => ({
          productName: it.productName.trim(), quantity: Number(it.quantity), unitPrice: Number(it.unitPrice),
        })),
      };
      if (!payload.customerId || !payload.collaboratorId) throw new Error('Vui lòng chọn khách hàng và người ghi');
      if (payload.items.some((i) => !i.productName || i.quantity <= 0 || i.unitPrice < 0)) {
        throw new Error('Mỗi dòng sản phẩm cần tên, số lượng > 0 và đơn giá hợp lệ');
      }
      if (payload.discountAmount > calc.subtotal) throw new Error('Ưu đãi không được lớn hơn tổng tiền hàng');
      if (order) await api(`/orders/${order.id}`, { method: 'PUT', body: JSON.stringify(payload) });
      else await api('/orders', { method: 'POST', body: JSON.stringify(payload) });
      toast(order ? 'Đã cập nhật đơn hàng' : 'Đã tạo đơn hàng');
      onSaved();
    } catch (err: any) { setError(err.message); }
    finally { setSaving(false); }
  };

  const saveQuickCustomer = async () => {
    try {
      const created = await api<Customer>('/customers', {
        method: 'POST',
        body: JSON.stringify({ code: quick.code || nextCustomerCode.data?.code || '', name: quick.name, phone: quick.phone, address: quick.address, note: '' }),
      });
      setDraft((d) => ({ ...d, customerId: String(created.id) }));
      setQuickAdd(false);
      setQuick({ code: '', name: '', phone: '', address: '' });
      toast(`Đã thêm khách ${created.name}`);
      onCustomerCreated();
    } catch (err: any) { toast(err.message, true); }
  };

  return (
    <Modal title={order ? `Sửa đơn ${order.code}` : 'Thêm đơn hàng mới'} onClose={onClose}>
      <form onSubmit={submit}>
        <div className="form-grid">
          <div className="field"><label>Mã đơn (tự sinh)</label>
            <input className="input" value={draft.code} onChange={(e) => set('code', e.target.value)}
              placeholder={nextCode.data?.code || 'Đang sinh mã…'} required />
          </div>
          <div className="field"><label>Ngày đặt hàng</label>
            <input className="input" type="date" value={draft.orderDate}
              onChange={(e) => { setDateAuto(false); set('orderDate', e.target.value); }} required />
          </div>
          <div className="field">
            <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>Khách hàng *</span>
              <button type="button" className="btn btn-sm btn-ghost" style={{ padding: '2px 6px' }} onClick={() => setQuickAdd(true)}>
                <UserPlus size={13} /> Thêm nhanh
              </button>
            </label>
            <select className="input" value={draft.customerId} onChange={(e) => set('customerId', e.target.value)} required>
              <option value="">-- Chọn khách hàng --</option>
              {customers.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}
            </select>
          </div>
          <div className="field"><label>Người ghi (CTV) *</label>
            <select className="input" value={draft.collaboratorId} onChange={(e) => set('collaboratorId', e.target.value)} required>
              <option value="">-- Chọn CTV --</option>
              {collaborators.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.code}) · {c.commission_rate}%</option>)}
            </select>
          </div>
        </div>

        <div style={{ marginTop: 18 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <label style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text-muted)' }}>Danh sách sản phẩm *</label>
            <button type="button" className="btn btn-sm" onClick={() => setDraft((d) => ({ ...d, items: [...d.items, { productName: '', quantity: '1', unitPrice: '0' }] }))}>
              <Plus size={14} /> Thêm sản phẩm
            </button>
          </div>
          <div className="item-row" style={{ fontSize: 11, fontWeight: 800, color: 'var(--text-muted)', padding: '0 2px' }}>
            <span>Tên sản phẩm</span><span>Số lượng</span><span>Đơn giá (₫)</span><span>Thành tiền</span><span />
          </div>
          {draft.items.map((it, idx) => (
            <div className="item-row" key={idx}>
              <input className="input" placeholder="Tên sản phẩm" value={it.productName} onChange={(e) => setItem(idx, 'productName', e.target.value)} required />
              <input className="input" type="number" min="0.01" step="any" value={it.quantity} onChange={(e) => setItem(idx, 'quantity', e.target.value)} required />
              <input className="input" type="number" min="0" step="any" value={it.unitPrice} onChange={(e) => setItem(idx, 'unitPrice', e.target.value)} required />
              <div className="num" style={{ fontSize: 13 }}>{vnd(roundVnd(Number(it.quantity || 0) * Number(it.unitPrice || 0)))}</div>
              <button type="button" className="btn btn-sm icon-btn btn-danger" disabled={draft.items.length === 1}
                onClick={() => setDraft((d) => ({ ...d, items: d.items.filter((_, i) => i !== idx) }))} title="Xóa dòng">
                <X size={14} />
              </button>
            </div>
          ))}
        </div>

        <div className="form-grid" style={{ marginTop: 14 }}>
          <div className="field"><label>Số tiền ưu đãi (₫)</label>
            <input className="input" type="number" min="0" step="1" value={draft.discountAmount} onChange={(e) => set('discountAmount', e.target.value)} />
          </div>
          <div className="field"><label>Ghi chú ưu đãi (chuỗi tự do)</label>
            <input className="input" placeholder="VD: khách cũ, tặng ship…" value={draft.discountNote} onChange={(e) => set('discountNote', e.target.value)} />
          </div>
          <div className="field"><label>Tình trạng thanh toán</label>
            <select className="input" value={draft.paymentStatus} onChange={(e) => set('paymentStatus', e.target.value)}>
              {PAYMENT_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>
          <div className="field"><label>Tình trạng vận chuyển</label>
            <select className="input" value={draft.shippingStatus} onChange={(e) => set('shippingStatus', e.target.value)}>
              {SHIPPING_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>
          <div className="field full"><label>Note / Ghi chú đơn</label>
            <textarea className="input" value={draft.note} onChange={(e) => set('note', e.target.value)} placeholder="Ghi chú thêm về đơn hàng…" />
          </div>
        </div>

        <div className="totals-box">
          <div className="total-line"><span className="muted">Tổng tiền hàng</span><span>{vnd(calc.subtotal)}</span></div>
          <div className="total-line"><span className="muted">Ưu đãi {draft.discountNote ? `(${draft.discountNote})` : ''}</span><span>− {vnd(calc.discount)}</span></div>
          <div className="total-line grand"><span>Thành tiền</span><span>{vnd(calc.total)}</span></div>
        </div>
        <div className="revenue-preview">
          {calc.eligible ? (
            <>☀️ Đủ điều kiện hiển thị doanh thu: <b>{vnd(calc.total)}</b> − Hoa hồng {selectedCollab?.name ?? 'CTV'} ({rate}%) = <strong>{vnd(calc.revenue)}</strong></>
          ) : (
            <>Doanh thu sẽ hiển thị khi chọn <b>Thanh toán full</b> và <b>Đã xong</b>. Hoa hồng người ghi: {rate}%.</>
          )}
        </div>

        {error && <div className="toast error" style={{ marginTop: 12 }}>{error}</div>}
        <div className="form-actions">
          <button type="button" className="btn" onClick={onClose}>Hủy</button>
          <button className="btn btn-primary" disabled={saving} type="submit">{saving ? 'Đang lưu…' : order ? 'Lưu thay đổi' : 'Tạo đơn'}</button>
        </div>
      </form>

      {quickAdd && (
        <Modal title="Thêm khách hàng nhanh" onClose={() => setQuickAdd(false)} small>
          <div style={{ display: 'grid', gap: 12 }}>
            <div className="field"><label>Mã khách (tự sinh)</label>
              <input className="input" value={quick.code} onChange={(e) => setQuick((q) => ({ ...q, code: e.target.value }))} placeholder={nextCustomerCode.data?.code || 'Đang sinh mã…'} />
            </div>
            <div className="field"><label>Tên khách *</label>
              <input className="input" value={quick.name} onChange={(e) => setQuick((q) => ({ ...q, name: e.target.value }))} required />
            </div>
            <div className="field"><label>SĐT</label>
              <input className="input" value={quick.phone} onChange={(e) => setQuick((q) => ({ ...q, phone: e.target.value }))} />
            </div>
            <div className="field"><label>Địa chỉ</label>
              <input className="input" value={quick.address} onChange={(e) => setQuick((q) => ({ ...q, address: e.target.value }))} />
            </div>
            <div className="form-actions">
              <button className="btn" onClick={() => setQuickAdd(false)}>Hủy</button>
              <button className="btn btn-primary" onClick={saveQuickCustomer}>Lưu & chọn</button>
            </div>
          </div>
        </Modal>
      )}
    </Modal>
  );
}
