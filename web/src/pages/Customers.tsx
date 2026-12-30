import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { api, qs } from '../lib/api';
import type { Customer } from '../lib/types';
import { ConfirmDialog, EmptyState, Modal, useToast } from '../components/Ui';

type Draft = { code: string; name: string; address: string; phone: string; note: string };
const empty: Draft = { code: '', name: '', address: '', phone: '', note: '' };

export function Customers() {
  const qc = useQueryClient();
  const toast = useToast();
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState<Customer | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Customer | null>(null);

  const list = useQuery({ queryKey: ['customers', q], queryFn: () => api<Customer[]>(`/customers${qs({ q })}`) });
  const nextCode = useQuery({ queryKey: ['next-customer-code'], queryFn: () => api<{ code: string }>('/customers/next-code'), enabled: editing === 'new' });

  const remove = useMutation({
    mutationFn: (id: number) => api(`/customers/${id}`, { method: 'DELETE' }),
    onSuccess: () => { toast('Đã xóa khách hàng'); qc.invalidateQueries(); },
    onError: (e: any) => toast(e.message, true),
  });

  return (
    <div className="card">
      <div className="card-header">
        <div><h2 className="card-title">Danh sách khách hàng</h2><div className="card-sub">{list.data?.length ?? 0} khách hàng</div></div>
        <div style={{ display: 'flex', gap: 8 }}>
          <div style={{ position: 'relative' }}>
            <Search size={15} style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
            <input className="input" style={{ paddingLeft: 34 }} placeholder="Tìm mã, tên, sđt…" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <button className="btn btn-primary" onClick={() => setEditing('new')}><Plus size={16} /> Thêm khách</button>
        </div>
      </div>

      {list.isLoading ? <EmptyState text="Đang tải…" /> : !list.data?.length ? <EmptyState text="Chưa có khách hàng nào." /> : (
        <div className="table-wrap">
          <table className="data">
            <thead><tr><th>Mã</th><th>Tên khách hàng</th><th>Địa chỉ</th><th>SĐT</th><th>Note</th><th className="num">Số đơn</th><th style={{ textAlign: 'right' }}>Thao tác</th></tr></thead>
            <tbody>
              {list.data.map((c) => (
                <tr key={c.id}>
                  <td className="mono cell-main">{c.code}</td>
                  <td className="cell-main">{c.name}</td>
                  <td>{c.address || <span className="muted">—</span>}</td>
                  <td>{c.phone || <span className="muted">—</span>}</td>
                  <td className="muted">{c.note || '—'}</td>
                  <td className="num">{c.order_count ?? 0}</td>
                  <td>
                    <div className="actions">
                      <button className="btn btn-sm icon-btn" onClick={() => setEditing(c)} title="Sửa"><Pencil size={15} /></button>
                      <button className="btn btn-sm icon-btn btn-danger" onClick={() => setDeleting(c)} title="Xóa"><Trash2 size={15} /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {editing && (
        <CustomerForm
          customer={editing === 'new' ? null : editing}
          suggestedCode={nextCode.data?.code ?? ''}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); qc.invalidateQueries(); }}
        />
      )}
      {deleting && (
        <ConfirmDialog
          title="Xóa khách hàng"
          message={`Xóa khách hàng ${deleting.code} · ${deleting.name}? Khách đã có đơn sẽ không thể xóa để giữ lịch sử.`}
          onClose={() => setDeleting(null)}
          onConfirm={() => remove.mutateAsync(deleting.id)}
        />
      )}
    </div>
  );
}

function CustomerForm({ customer, suggestedCode, onClose, onSaved }: {
  customer: Customer | null; suggestedCode: string; onClose: () => void; onSaved: () => void;
}) {
  const toast = useToast();
  const [draft, setDraft] = useState<Draft>(() => customer
    ? { code: customer.code, name: customer.name, address: customer.address, phone: customer.phone, note: customer.note }
    : { ...empty, code: suggestedCode });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!customer && suggestedCode) setDraft((d) => (d.code ? d : { ...d, code: suggestedCode }));
  }, [customer, suggestedCode]);
  const set = (k: keyof Draft, v: string) => setDraft((d) => ({ ...d, [k]: v }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setError(''); setSaving(true);
    try {
      if (customer) await api(`/customers/${customer.id}`, { method: 'PUT', body: JSON.stringify(draft) });
      else await api('/customers', { method: 'POST', body: JSON.stringify(draft) });
      toast(customer ? 'Đã cập nhật khách hàng' : 'Đã thêm khách hàng');
      onSaved();
    } catch (err: any) { setError(err.message); }
    finally { setSaving(false); }
  };

  return (
    <Modal title={customer ? `Sửa khách ${customer.code}` : 'Thêm khách hàng'} onClose={onClose}>
      <form onSubmit={submit}>
        <div className="form-grid">
          <div className="field"><label>Mã khách hàng (tự sinh)</label><input className="input" value={draft.code} onChange={(e) => set('code', e.target.value)} placeholder="Đang sinh mã…" required /></div>
          <div className="field"><label>Tên khách hàng *</label><input className="input" value={draft.name} onChange={(e) => set('name', e.target.value)} required /></div>
          <div className="field"><label>Số điện thoại</label><input className="input" value={draft.phone} onChange={(e) => set('phone', e.target.value)} /></div>
          <div className="field"><label>Địa chỉ</label><input className="input" value={draft.address} onChange={(e) => set('address', e.target.value)} /></div>
          <div className="field full"><label>Note</label><textarea className="input" value={draft.note} onChange={(e) => set('note', e.target.value)} /></div>
        </div>
        {error && <div className="toast error" style={{ marginTop: 12 }}>{error}</div>}
        <div className="form-actions">
          <button type="button" className="btn" onClick={onClose}>Hủy</button>
          <button className="btn btn-primary" disabled={saving} type="submit">{saving ? 'Đang lưu…' : 'Lưu'}</button>
        </div>
      </form>
    </Modal>
  );
}
