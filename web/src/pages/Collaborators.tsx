import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Trash2, Crown } from 'lucide-react';
import { api } from '../lib/api';
import { vnd } from '../lib/format';
import type { Collaborator } from '../lib/types';
import { Badge, ConfirmDialog, EmptyState, Modal, useToast } from '../components/Ui';

type Draft = { code: string; name: string; commissionRate: string; active: boolean };

export function Collaborators() {
  const qc = useQueryClient();
  const toast = useToast();
  const [editing, setEditing] = useState<Collaborator | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Collaborator | null>(null);
  const list = useQuery({ queryKey: ['collaborators'], queryFn: () => api<Collaborator[]>('/collaborators') });
  const nextCode = useQuery({ queryKey: ['next-collab-code'], queryFn: () => api<{ code: string }>('/collaborators/next-code'), enabled: editing === 'new' });

  const remove = useMutation({
    mutationFn: (id: number) => api(`/collaborators/${id}`, { method: 'DELETE' }),
    onSuccess: () => { toast('Đã xóa CTV'); qc.invalidateQueries(); },
    onError: (e: any) => toast(e.message, true),
  });

  return (
    <div className="card">
      <div className="card-header">
        <div>
          <h2 className="card-title">Cộng tác viên</h2>
          <div className="card-sub">Hoa hồng được lưu cố định vào từng đơn tại thời điểm lập đơn · Boss luôn 0%</div>
        </div>
        <button className="btn btn-primary" onClick={() => setEditing('new')}><Plus size={16} /> Thêm CTV</button>
      </div>

      {list.isLoading ? <EmptyState text="Đang tải…" /> : !list.data?.length ? <EmptyState text="Chưa có cộng tác viên nào." /> : (
        <div className="table-wrap">
          <table className="data">
            <thead><tr><th>Mã</th><th>Tên CTV</th><th className="num">Hoa hồng</th><th>Trạng thái</th><th className="num">Số đơn</th><th className="num">Tổng doanh thu</th><th style={{ textAlign: 'right' }}>Thao tác</th></tr></thead>
            <tbody>
              {list.data.map((c) => (
                <tr key={c.id}>
                  <td className="mono cell-main">{c.code}</td>
                  <td className="cell-main" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    {c.name} {c.is_boss && <Badge label="Boss · Nhận đủ" tone="badge-green" />}
                  </td>
                  <td className="num">{c.commission_rate}%</td>
                  <td><Badge label={c.active ? 'Đang hợp tác' : 'Ngưng hợp tác'} tone={c.active ? 'badge-green' : 'badge-gray'} /></td>
                  <td className="num">{c.order_count ?? 0}</td>
                  <td className="num revenue-cell">{vnd(c.total_revenue ?? 0)}</td>
                  <td>
                    <div className="actions">
                      {!c.is_boss && <button className="btn btn-sm icon-btn" onClick={() => setEditing(c)} title="Sửa"><Pencil size={15} /></button>}
                      {!c.is_boss && <button className="btn btn-sm icon-btn btn-danger" onClick={() => setDeleting(c)} title="Xóa"><Trash2 size={15} /></button>}
                      {c.is_boss && <Crown size={16} color="var(--accent)" />}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {editing && (
        <CollabForm
          collaborator={editing === 'new' ? null : editing}
          suggestedCode={nextCode.data?.code ?? ''}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); qc.invalidateQueries(); }}
        />
      )}
      {deleting && (
        <ConfirmDialog
          title="Xóa cộng tác viên"
          message={`Xóa CTV ${deleting.code} · ${deleting.name}? Nếu đã có đơn, vui lòng dùng "Ngưng hợp tác" thay vì xóa.`}
          onClose={() => setDeleting(null)}
          onConfirm={() => remove.mutateAsync(deleting.id)}
        />
      )}
    </div>
  );
}

function CollabForm({ collaborator, suggestedCode, onClose, onSaved }: {
  collaborator: Collaborator | null; suggestedCode: string; onClose: () => void; onSaved: () => void;
}) {
  const toast = useToast();
  const [draft, setDraft] = useState<Draft>(() => collaborator
    ? { code: collaborator.code, name: collaborator.name, commissionRate: String(collaborator.commission_rate), active: collaborator.active }
    : { code: '', name: '', commissionRate: '10', active: true });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!collaborator && suggestedCode) setDraft((d) => (d.code ? d : { ...d, code: suggestedCode }));
  }, [collaborator, suggestedCode]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setError(''); setSaving(true);
    try {
      const body = { ...draft, commissionRate: Number(draft.commissionRate) };
      if (collaborator) await api(`/collaborators/${collaborator.id}`, { method: 'PUT', body: JSON.stringify(body) });
      else await api('/collaborators', { method: 'POST', body: JSON.stringify(body) });
      toast(collaborator ? 'Đã cập nhật CTV' : 'Đã thêm CTV');
      onSaved();
    } catch (err: any) { setError(err.message); }
    finally { setSaving(false); }
  };

  return (
    <Modal title={collaborator ? `Sửa CTV ${collaborator.code}` : 'Thêm cộng tác viên'} onClose={onClose} small>
      <form onSubmit={submit}>
        <div style={{ display: 'grid', gap: 12 }}>
          <div className="field"><label>Mã CTV (tự sinh)</label><input className="input" value={draft.code} onChange={(e) => setDraft((d) => ({ ...d, code: e.target.value }))} placeholder="Đang sinh mã…" required /></div>
          <div className="field"><label>Tên CTV *</label><input className="input" value={draft.name} onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))} required /></div>
          <div className="field"><label>Hoa hồng (%) *</label>
            <input className="input" type="number" min="0" max="100" step="0.5" value={draft.commissionRate} onChange={(e) => setDraft((d) => ({ ...d, commissionRate: e.target.value }))} required />
          </div>
          {collaborator && (
            <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13 }}>
              <input type="checkbox" checked={draft.active} onChange={(e) => setDraft((d) => ({ ...d, active: e.target.checked }))} />
              Đang hợp tác
            </label>
          )}
          <div className="card-sub">Chỉ áp dụng cho đơn mới; đơn cũ giữ nguyên tỉ lệ hoa hồng đã lưu.</div>
          {error && <div className="toast error">{error}</div>}
          <div className="form-actions">
            <button type="button" className="btn" onClick={onClose}>Hủy</button>
            <button className="btn btn-primary" disabled={saving} type="submit">{saving ? 'Đang lưu…' : 'Lưu'}</button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
