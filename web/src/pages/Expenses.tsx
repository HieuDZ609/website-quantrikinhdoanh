import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Pencil, Plus, RotateCcw, Search, Trash2, Wallet } from 'lucide-react';
import { api, qs } from '../lib/api';
import { displayDate, EXPENSE_CATEGORIES, expenseCategoryLabel, todayIso, vnd } from '../lib/format';
import type { Expense } from '../lib/types';
import { Badge, ConfirmDialog, EmptyState, Modal, useToast } from '../components/Ui';

type Tab = 'active' | 'deleted';
type Draft = {
  code: string; expenseDate: string; category: string; title: string;
  amount: string; payee: string; orderId: string; note: string;
};

const empty = (): Draft => ({
  code: '', expenseDate: todayIso(), category: 'GOODS', title: '',
  amount: '', payee: '', orderId: '', note: '',
});

export function Expenses() {
  const qc = useQueryClient();
  const toast = useToast();
  const [tab, setTab] = useState<Tab>('active');
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [editing, setEditing] = useState<Expense | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Expense | null>(null);

  const filters = { tab, q, category, from, to };
  const list = useQuery({ queryKey: ['expenses', filters], queryFn: () => api<Expense[]>(`/expenses${qs(filters)}`) });
  const counts = useQuery({ queryKey: ['expense-counts'], queryFn: () => api<{ active: number; deleted: number }>('/expenses/counts') });
  const summary = useQuery({ queryKey: ['expense-summary'], queryFn: () => api<{ totalAmount: number; count: number }>(`/expenses/summary${qs({ q, category, from, to })}`) });

  const remove = useMutation({
    mutationFn: (id: number) => api(`/expenses/${id}`, { method: 'DELETE' }),
    onSuccess: () => { toast('Đã xóa khoản chi'); qc.invalidateQueries(); },
    onError: (e: any) => toast(e.message, true),
  });
  const restore = useMutation({
    mutationFn: (id: number) => api(`/expenses/${id}/restore`, { method: 'POST' }),
    onSuccess: () => { toast('Đã khôi phục khoản chi'); qc.invalidateQueries(); },
    onError: (e: any) => toast(e.message, true),
  });

  const totalOnPage = (list.data ?? []).reduce((s, e) => s + e.amount, 0);

  return (
    <div className="section-gap">
      <div className="kpi-grid">
        <div className="kpi accent">
          <div className="kpi-label"><Wallet size={15} /> Tổng chi (theo bộ lọc)</div>
          <div className="kpi-value">{vnd(summary.data?.totalAmount ?? 0)}</div>
          <div className="kpi-meta">{summary.data?.count ?? 0} khoản chi đang có</div>
        </div>
        <div className="kpi">
          <div className="kpi-label">Tổng chi trên trang</div>
          <div className="kpi-value">{vnd(totalOnPage)}</div>
          <div className="kpi-meta">Tính theo danh sách đang hiển thị</div>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Chi tiêu</h2>
            <div className="card-sub">Ghi lại các khoản chi (nhập hàng, ship, vận hành…). Khoản chi chỉ để theo dõi, không trừ vào Doanh thu đơn.</div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <a className="btn" href={`/api/expenses/export${qs(filters)}`} download="chi-tieu.csv"><Download size={15} /> Xuất CSV</a>
            {tab !== 'deleted' && <button className="btn btn-primary" onClick={() => setEditing('new')}><Plus size={16} /> Thêm khoản chi</button>}
          </div>
        </div>

        <div className="tabs" style={{ marginBottom: 14 }}>
          <button className={`tab ${tab === 'active' ? 'active' : ''}`} onClick={() => setTab('active')}>Khoản chi {counts.data ? <span className="tab-count">{counts.data.active}</span> : null}</button>
          <button className={`tab ${tab === 'deleted' ? 'active' : ''}`} onClick={() => setTab('deleted')}>Đã xóa {counts.data ? <span className="tab-count">{counts.data.deleted}</span> : null}</button>
        </div>

        <div className="filter-bar" style={{ marginBottom: 16 }}>
          <div style={{ position: 'relative', flex: '1 1 220px' }}>
            <Search size={15} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
            <input className="input search" style={{ paddingLeft: 36 }} placeholder="Tìm mã, nội dung, người nhận, mã đơn…" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <select className="input" value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">Tất cả nhóm chi</option>
            {EXPENSE_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          </select>
          <input className="input" type="date" value={from} onChange={(e) => setFrom(e.target.value)} title="Từ ngày" />
          <input className="input" type="date" value={to} onChange={(e) => setTo(e.target.value)} title="Đến ngày" />
          {(q || category || from || to) && <button className="btn btn-sm btn-ghost" onClick={() => { setQ(''); setCategory(''); setFrom(''); setTo(''); }}>Xóa lọc</button>}
        </div>

        {list.isLoading ? <EmptyState text="Đang tải khoản chi…" /> : !list.data?.length ? (
          <EmptyState text={tab === 'deleted' ? 'Chưa có khoản chi bị xóa.' : 'Chưa có khoản chi nào.'} />
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead><tr><th>Mã chi</th><th>Ngày</th><th>Nhóm chi</th><th>Nội dung</th><th className="num">Số tiền</th><th>Người nhận</th><th>Đơn liên quan</th><th style={{ textAlign: 'right' }}>Thao tác</th></tr></thead>
              <tbody>
                {list.data.map((e) => (
                  <tr key={e.id}>
                    <td className="mono cell-main">{e.code}</td>
                    <td>{displayDate(e.expense_date)}</td>
                    <td><Badge label={expenseCategoryLabel(e.category)} tone="badge-amber" /></td>
                    <td><div className="cell-main">{e.title}</div>{e.note && <div className="cell-sub">{e.note}</div>}</td>
                    <td className="num" style={{ fontWeight: 800, color: '#e11d48' }}>{vnd(e.amount)}</td>
                    <td>{e.payee || <span className="muted">—</span>}</td>
                    <td>{e.order_code ? <span className="mono">{e.order_code}</span> : <span className="muted">—</span>}</td>
                    <td>
                      <div className="actions">
                        {tab === 'deleted' ? (
                          <button className="btn btn-sm" onClick={() => restore.mutate(e.id)}><RotateCcw size={14} /> Khôi phục</button>
                        ) : (
                          <>
                            <button className="btn btn-sm icon-btn" onClick={() => setEditing(e)} title="Sửa"><Pencil size={15} /></button>
                            <button className="btn btn-sm icon-btn btn-danger" onClick={() => setDeleting(e)} title="Xóa"><Trash2 size={15} /></button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {editing && <ExpenseForm expense={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); qc.invalidateQueries(); }} />}
      {deleting && (
        <ConfirmDialog
          title="Xóa khoản chi"
          message={`Xóa khoản chi ${deleting.code} (${deleting.title})? Bạn có thể khôi phục ở tab Đã xóa.`}
          onClose={() => setDeleting(null)}
          onConfirm={() => remove.mutateAsync(deleting.id)}
        />
      )}
    </div>
  );
}

function ExpenseForm({ expense, onClose, onSaved }: { expense: Expense | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [draft, setDraft] = useState<Draft>(() => expense ? {
    code: expense.code, expenseDate: String(expense.expense_date).slice(0, 10),
    category: expense.category, title: expense.title, amount: String(expense.amount),
    payee: expense.payee || '', orderId: expense.order_id ? String(expense.order_id) : '', note: expense.note || '',
  } : empty());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const nextCode = useQuery({
    queryKey: ['next-expense-code'],
    queryFn: () => api<{ code: string }>('/expenses/next-code'),
    enabled: !expense,
  });
  useEffect(() => {
    if (!expense && nextCode.data?.code) {
      const code = nextCode.data.code;
      const d = code.match(/^CP-(\d{4})(\d{2})(\d{2})-/);
      setDraft((prev) => ({
        ...prev,
        code: prev.code || code,
        expenseDate: d ? `${d[1]}-${d[2]}-${d[3]}` : prev.expenseDate,
      }));
    }
  }, [expense, nextCode.data]);

  const set = (k: keyof Draft, v: string) => setDraft((d) => ({ ...d, [k]: v }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setError(''); setSaving(true);
    try {
      const payload = {
        code: draft.code || nextCode.data?.code || '',
        expenseDate: draft.expenseDate,
        category: draft.category,
        title: draft.title.trim(),
        amount: Number(draft.amount || 0),
        payee: draft.payee,
        orderId: draft.orderId ? Number(draft.orderId) : null,
        note: draft.note,
      };
      if (!payload.title) throw new Error('Vui lòng nhập nội dung chi tiêu');
      if (expense) await api(`/expenses/${expense.id}`, { method: 'PUT', body: JSON.stringify(payload) });
      else await api('/expenses', { method: 'POST', body: JSON.stringify(payload) });
      toast(expense ? 'Đã cập nhật khoản chi' : 'Đã thêm khoản chi');
      onSaved();
    } catch (err: any) { setError(err.message); }
    finally { setSaving(false); }
  };

  return (
    <Modal title={expense ? `Sửa khoản chi ${expense.code}` : 'Thêm khoản chi'} onClose={onClose}>
      <form onSubmit={submit}>
        <div className="form-grid">
          <div className="field"><label>Mã chi (tự sinh)</label>
            <input className="input" value={draft.code} onChange={(e) => set('code', e.target.value)} placeholder={nextCode.data?.code || 'Đang sinh mã…'} required />
          </div>
          <div className="field"><label>Ngày chi</label>
            <input className="input" type="date" value={draft.expenseDate} onChange={(e) => set('expenseDate', e.target.value)} required />
          </div>
          <div className="field"><label>Nhóm chi</label>
            <select className="input" value={draft.category} onChange={(e) => set('category', e.target.value)}>
              {EXPENSE_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
            </select>
          </div>
          <div className="field"><label>Số tiền (₫) *</label>
            <input className="input" type="number" min="0" step="1" value={draft.amount} onChange={(e) => set('amount', e.target.value)} required />
          </div>
          <div className="field full"><label>Nội dung chi *</label>
            <input className="input" placeholder="VD: Nhập 50 áo thun, phí ship đơn #..., tiền điện tháng..." value={draft.title} onChange={(e) => set('title', e.target.value)} required />
          </div>
          <div className="field"><label>Người nhận / Bên nhận</label>
            <input className="input" placeholder="Tên người/cửa hàng nhận tiền" value={draft.payee} onChange={(e) => set('payee', e.target.value)} />
          </div>
          <div className="field"><label>Mã đơn liên quan (ID, tuỳ chọn)</label>
            <input className="input" type="number" min="1" placeholder="VD: 12 (để trống nếu không gắn đơn)" value={draft.orderId} onChange={(e) => set('orderId', e.target.value)} />
          </div>
          <div className="field full"><label>Ghi chú</label>
            <textarea className="input" value={draft.note} onChange={(e) => set('note', e.target.value)} placeholder="Ghi chú thêm…" />
          </div>
        </div>
        <div className="card-sub" style={{ marginTop: 10 }}>Lưu ý: khoản chi này chỉ để theo dõi, không tự động trừ vào «Doanh thu» của đơn (doanh thu vẫn tính theo công thức cũ).</div>
        {error && <div className="toast error" style={{ marginTop: 12 }}>{error}</div>}
        <div className="form-actions">
          <button type="button" className="btn" onClick={onClose}>Hủy</button>
          <button className="btn btn-primary" disabled={saving} type="submit">{saving ? 'Đang lưu…' : 'Lưu khoản chi'}</button>
        </div>
      </form>
    </Modal>
  );
}
