import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, CheckCircle2, Inbox, X } from 'lucide-react';

export function Badge({ label, tone = 'gray' }: { label: string; tone?: string }) {
  return <span className={`badge ${tone}`}>{label}</span>;
}

export function Modal({
  title, onClose, children, small,
}: { title: string; onClose: () => void; children: ReactNode; small?: boolean }) {
  return createPortal(
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`modal ${small ? 'small' : ''}`}>
        <div className="modal-header">
          <h3 className="modal-title">{title}</h3>
          <button className="btn icon-btn btn-ghost" onClick={onClose} aria-label="Đóng"><X size={18} /></button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

export function ConfirmDialog({
  title, message, onConfirm, onClose,
}: { title: string; message: string; onConfirm: () => Promise<void> | void; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async () => {
    setBusy(true); setError('');
    try { await onConfirm(); onClose(); }
    catch (err: any) { setError(err.message ?? 'Có lỗi xảy ra'); }
    finally { setBusy(false); }
  };
  return (
    <Modal title={title} onClose={onClose} small>
      <p style={{ margin: '0 0 16px', lineHeight: 1.6, color: 'var(--text-muted)' }}>{message}</p>
      {error && <div className="toast error" style={{ marginBottom: 12 }}>{error}</div>}
      <div className="form-actions">
        <button className="btn" onClick={onClose}>Hủy</button>
        <button className="btn btn-danger" disabled={busy} onClick={run}>{busy ? 'Đang xử lý…' : 'Xác nhận'}</button>
      </div>
    </Modal>
  );
}

export function EmptyState({ text }: { text: string }) {
  return <div className="empty"><Inbox size={30} /><div>{text}</div></div>;
}

interface ToastItem { id: number; message: string; error?: boolean }
const ToastCtx = createContext<(message: string, error?: boolean) => void>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const push = useCallback((message: string, error = false) => {
    const id = Date.now() + Math.random();
    setItems((prev) => [...prev, { id, message, error }]);
    setTimeout(() => setItems((prev) => prev.filter((i) => i.id !== id)), 4200);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toast-stack">
        {items.map((i) => (
          <div key={i.id} className={`toast ${i.error ? 'error' : ''}`}>
            {i.error ? <AlertCircle size={16} /> : <CheckCircle2 size={16} color="var(--accent)" />}
            <span>{i.message}</span>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

export const useToast = () => useContext(ToastCtx);
