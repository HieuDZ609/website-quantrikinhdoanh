import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Bar, BarChart, CartesianGrid, Cell, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import {
  ArrowLeft, ArrowRight, CalendarDays, ClipboardList, Coins, Download,
  Package, TrendingUp, Users, UserCheck, AlertTriangle, Wallet,
} from 'lucide-react';
import { api, qs } from '../lib/api';
import { displayDate, paymentMeta, shippingMeta, shortVnd, vnd } from '../lib/format';
import { useSolarTheme } from '../lib/theme';
import type { Collaborator, DashboardSummary, RevenueReport } from '../lib/types';
import { EmptyState } from '../components/Ui';
import { CustomerDetailModal, OrderDetailModal } from '../components/Details';

type Mode = 'week' | 'month' | 'year';

function mondayOf(d: Date): Date {
  const copy = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  copy.setDate(copy.getDate() - ((copy.getDay() + 6) % 7));
  return copy;
}
function iso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function shiftDate(isoStr: string, days: number): string {
  const [y, m, d] = isoStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d + days);
  return iso(dt);
}

function downloadCsv(filename: string, headers: string[], rows: (string | number)[][]) {
  const bom = '\uFEFF';
  const csv = bom + [headers, ...rows]
    .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))
    .join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

export function Dashboard() {
  const { theme } = useSolarTheme();
  const [mode, setMode] = useState<Mode>('week');
  const [period, setPeriod] = useState<string>(() => iso(mondayOf(new Date())));
  const [collaboratorId, setCollaboratorId] = useState('');
  const [detailOrderId, setDetailOrderId] = useState<number | null>(null);
  const [customerDetailId, setCustomerDetailId] = useState<number | null>(null);

  const summary = useQuery({ queryKey: ['summary'], queryFn: () => api<DashboardSummary>('/dashboard/summary') });
  const collaborators = useQuery({ queryKey: ['collaborators'], queryFn: () => api<Collaborator[]>('/collaborators') });
  const report = useQuery({
    queryKey: ['revenue', mode, period, collaboratorId],
    queryFn: () => api<RevenueReport>(`/dashboard/revenue${qs({ mode, period: mode === 'year' ? undefined : period, collaboratorId })}`),
  });

  const colors = useMemo(() => {
    const s = getComputedStyle(document.documentElement);
    return {
      from: s.getPropertyValue('--bar-from').trim() || '#f59e0b',
      to: s.getPropertyValue('--bar-to').trim() || '#fbbf24',
      text: s.getPropertyValue('--text').trim() || '#333',
      surface: s.getPropertyValue('--surface-strong').trim() || '#fff',
      border: s.getPropertyValue('--border').trim() || '#ddd',
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [theme]);

  const switchMode = (next: Mode) => {
    setMode(next);
    if (next === 'week') setPeriod(iso(mondayOf(new Date())));
    else if (next === 'month') setPeriod(String(new Date().getFullYear()));
    else setPeriod(String(new Date().getFullYear()));
  };
  const navigate = (dir: -1 | 1) => {
    if (mode === 'week') setPeriod((p) => shiftDate(p, dir * 7));
    else if (mode === 'month') setPeriod((p) => String(Number(p) + dir));
  };

  const s = summary.data;
  const r = report.data;
  const maxBucket = r?.buckets.reduce((m, b) => Math.max(m, b.revenue), 0) ?? 0;

  return (
    <div className="section-gap">
      <div className="kpi-grid">
        <div className="kpi accent">
          <div className="kpi-label"><Coins size={15} /> Tổng doanh thu</div>
          <div className="kpi-value">{vnd(s?.totalRevenue ?? 0)}</div>
          <div className="kpi-meta">Chỉ tính đơn Thanh toán full + Đã xong</div>
        </div>
        <div className="kpi">
          <div className="kpi-label"><ClipboardList size={15} /> Tổng số đơn</div>
          <div className="kpi-value">{s?.totalOrders ?? 0}</div>
          <div className="kpi-meta">{s?.eligibleOrders ?? 0} đơn đã chốt doanh thu</div>
        </div>
        <Link className="kpi kpi-click" to="/orders?tab=active&paymentStatus=PAID_FULL&shippingStatus=NOT_DONE"
          title="Xem đơn đã thanh toán full nhưng chưa Đã xong">
          <div className="kpi-label"><Package size={15} /> Cần giao hàng</div>
          <div className="kpi-value">{s?.pendingShipping ?? 0}</div>
          <div className="kpi-meta">Đã thanh toán full nhưng chưa Đã xong · Nhấn để xem →</div>
        </Link>
        <Link className="kpi kpi-click" to="/orders?tab=active&shippingStatus=DONE&paymentStatus=NOT_PAID_FULL"
          title="Xem đơn đã Đã xong nhưng chưa thanh toán full">
          <div className="kpi-label"><AlertTriangle size={15} /> Cần thu tiền</div>
          <div className="kpi-value">{s?.pendingPayment ?? 0}</div>
          <div className="kpi-meta">Đã xong nhưng chưa Thanh toán full · Nhấn để xem →</div>
        </Link>
        <div className="kpi">
          <div className="kpi-label"><Users size={15} /> Khách hàng / CTV</div>
          <div className="kpi-value">{s?.customersCount ?? 0} <span style={{ fontSize: 16, color: 'var(--text-muted)' }}>/ {s?.collaboratorsCount ?? 0}</span></div>
          <div className="kpi-meta">Dữ liệu quản trị hiện có</div>
        </div>
        <Link className="kpi kpi-click" to="/expenses" title="Xem danh sách chi tiêu">
          <div className="kpi-label"><Wallet size={15} /> Tổng chi tiêu</div>
          <div className="kpi-value" style={{ color: '#e11d48' }}>{vnd(s?.totalExpenses ?? 0)}</div>
          <div className="kpi-meta">{s?.expensesCount ?? 0} khoản chi · Theo dõi riêng, không trừ doanh thu</div>
        </Link>
      </div>

      {/* Biểu đồ doanh thu */}
      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <TrendingUp size={18} color="var(--accent)" /> Biểu đồ doanh thu
            </h2>
            <div className="card-sub">Doanh thu sau hoa hồng CTV · ghi nhận theo ngày đặt hàng</div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <div className="tabs">
              {([['week', 'Theo tuần'], ['month', 'Theo tháng'], ['year', 'Theo năm']] as const).map(([m, label]) => (
                <button key={m} className={`tab ${mode === m ? 'active' : ''}`} onClick={() => switchMode(m)}>{label}</button>
              ))}
            </div>
            <select className="input" style={{ width: 'auto' }} value={collaboratorId} onChange={(e) => setCollaboratorId(e.target.value)}>
              <option value="">Tất cả CTV</option>
              {(collaborators.data ?? []).map((c) => (
                <option key={c.id} value={c.id}>{c.name} ({c.commission_rate}%)</option>
              ))}
            </select>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {mode !== 'year' && <button className="btn btn-sm icon-btn" onClick={() => navigate(-1)} title="Kỳ trước"><ArrowLeft size={15} /></button>}
            <span style={{ fontWeight: 800, fontSize: 14, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <CalendarDays size={15} color="var(--accent)" /> {r?.rangeLabel ?? 'Đang tải…'}
            </span>
            {mode !== 'year' && <button className="btn btn-sm icon-btn" onClick={() => navigate(1)} title="Kỳ sau"><ArrowRight size={15} /></button>}
            {mode === 'week' && period !== iso(mondayOf(new Date())) && (
              <button className="btn btn-sm btn-ghost" onClick={() => setPeriod(iso(mondayOf(new Date())))}>Về tuần hiện tại</button>
            )}
          </div>
          <div className="chart-stats">
            <span>Doanh thu kỳ: <b>{vnd(r?.totalRevenue ?? 0)}</b></span>
            <span>Đơn chốt: <b>{r?.totalOrders ?? 0}</b></span>
            <button
              className="btn btn-sm"
              disabled={!r || r.buckets.length === 0}
              onClick={() => r && downloadCsv(
                `doanh-thu-${mode}-${period}.csv`,
                ['Kỳ', 'Doanh thu', 'Số đơn', 'Tổng thành tiền', 'Hoa hồng CTV'],
                r.buckets.map((b) => [b.label, b.revenue, b.orderCount, b.totalAmount, b.commission]),
              )}
            ><Download size={14} /> Xuất CSV</button>
          </div>
        </div>

        {report.isLoading ? <div className="empty">Đang tải biểu đồ…</div> : (maxBucket === 0 ? (
          <EmptyState text="Chưa có đơn đủ điều kiện doanh thu trong kỳ này (cần Thanh toán full + Đã xong)." />
        ) : (
          <div className="chart-wrap">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={r?.buckets ?? []} margin={{ top: 30, right: 12, left: 4, bottom: 4 }}>
                <defs>
                  <linearGradient id="solarBar" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={colors.to} />
                    <stop offset="100%" stopColor={colors.from} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={colors.border} vertical={false} />
                <XAxis dataKey="label" tick={{ fill: colors.text, fontSize: 12 }} axisLine={false} tickLine={false} />
                <YAxis tickFormatter={shortVnd} tick={{ fill: colors.text, fontSize: 11 }} axisLine={false} tickLine={false} width={58} />
                <Tooltip
                  cursor={{ fill: 'rgba(148,163,184,0.12)' }}
                  contentStyle={{
                    background: colors.surface, border: `1px solid ${colors.border}`,
                    borderRadius: 12, color: colors.text, fontSize: 12.5,
                  }}
                  formatter={(value: any, _name, item: any) => [
                    vnd(Number(value)),
                    `Doanh thu · ${item.payload.orderCount} đơn`,
                  ]}
                  labelFormatter={(label, payload) => {
                    const p = payload?.[0]?.payload;
                    return p?.date ? `${label} (${displayDate(p.date)})` : String(label);
                  }}
                />
                <Bar dataKey="revenue" fill="url(#solarBar)" radius={[8, 8, 3, 3]} maxBarSize={54}>
                  {(r?.buckets ?? []).map((b) => (
                    <Cell key={b.key} fillOpacity={b.revenue > 0 ? 1 : 0.22} />
                  ))}
                  <LabelList
                    dataKey="revenue"
                    position="top"
                    formatter={(v: unknown) => (Number(v) > 0 ? shortVnd(Number(v)) : '')}
                    style={{ fill: colors.text, fontSize: 11, fontWeight: 700 }}
                  />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        ))}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 20 }}>
        <div className="card">
          <div className="card-header"><h3 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}><UserCheck size={17} color="var(--accent)" /> Doanh thu theo CTV</h3></div>
          <div className="table-wrap">
            <table className="data">
              <thead><tr><th>CTV</th><th className="num">Hoa hồng</th><th className="num">Đơn</th><th className="num">Doanh thu</th></tr></thead>
              <tbody>
                {(s?.revenueByCollaborator ?? []).map((c) => (
                  <tr key={c.id}>
                    <td><div className="cell-main">{c.name}</div><div className="cell-sub">{c.code}{c.isBoss ? ' · Nhận đủ' : ''}</div></td>
                    <td className="num">{c.commissionRate}%</td>
                    <td className="num">{c.orderCount}</td>
                    <td className="num revenue-cell">{vnd(c.revenue)}</td>
                  </tr>
                ))}
                {!s && <tr><td colSpan={4}><EmptyState text="Đang tải…" /></td></tr>}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card">
          <div className="card-header"><h3 className="card-title">Đơn hàng gần đây</h3></div>
          <div className="table-wrap">
            <table className="data">
              <thead><tr><th>Mã đơn</th><th>Khách</th><th>Trạng thái</th><th className="num">Doanh thu</th></tr></thead>
              <tbody>
                {(s?.recentOrders ?? []).map((o) => (
                  <tr key={o.id} className="row-click" title="Xem chi tiết đơn hàng" onClick={() => setDetailOrderId(o.id)}>
                    <td><div className="cell-main mono">{o.code}</div><div className="cell-sub">{displayDate(o.order_date)}</div></td>
                    <td><div className="cell-main">{o.customer_name}</div><div className="cell-sub">{o.collaborator_name}</div></td>
                    <td><div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                      <span className={`badge ${paymentMeta(o.payment_status).badge}`}>{paymentMeta(o.payment_status).label}</span>
                      <span className={`badge ${shippingMeta(o.shipping_status).badge}`}>{shippingMeta(o.shipping_status).label}</span>
                    </div></td>
                    <td className={`num ${o.revenue !== null ? 'revenue-cell' : 'muted'}`}>{vnd(o.revenue)}</td>
                  </tr>
                ))}
                {!s && <tr><td colSpan={4}><EmptyState text="Đang tải…" /></td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {detailOrderId !== null && (
        <OrderDetailModal
          orderId={detailOrderId}
          onClose={() => setDetailOrderId(null)}
          onOpenCustomer={(id) => { setDetailOrderId(null); setCustomerDetailId(id); }}
        />
      )}
      {customerDetailId !== null && (
        <CustomerDetailModal
          customerId={customerDetailId}
          onClose={() => setCustomerDetailId(null)}
          onOpenOrder={(id) => { setCustomerDetailId(null); setDetailOrderId(id); }}
        />
      )}
    </div>
  );
}
