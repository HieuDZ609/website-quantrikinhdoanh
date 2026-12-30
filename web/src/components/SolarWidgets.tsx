import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, LogOut, Menu, Moon, Sun, Sunrise, KeyRound } from 'lucide-react';
import { useSolarTheme } from '../lib/theme';
import { THEMES, type SolarThemeId } from '../lib/solar';
import { api } from '../lib/api';
import { Modal } from './Ui';

export function DaylightWidget() {
  const { daylight, sun, theme } = useSolarTheme();
  const x = 6 + 50 * sun.progress;
  const y = 28 - 20 * Math.sin(Math.PI * sun.progress);
  return (
    <div className="daylight-card" title={daylight.detail}>
      <div className="daylight-arc">
        <svg viewBox="0 0 62 36">
          <path d="M4 30 Q31 -4 58 30" fill="none" stroke="var(--border)" strokeWidth="2" strokeDasharray="3 3" />
          <line x1="2" y1="30" x2="60" y2="30" stroke="var(--border)" strokeWidth="1.5" />
          <circle cx={x} cy={y} r="5.5" fill="var(--bar-from)" opacity={sun.daylight ? 1 : 0.75} />
          <circle cx={x} cy={y} r="8.5" fill="var(--glow)" opacity="0.45" />
          {!sun.daylight && <path d="M50 6 a5 5 0 1 0 5 7 a4 4 0 1 1 -5 -7" fill="var(--sun-color)" />}
        </svg>
      </div>
      <div className="daylight-text">
        <span className="daylight-head">{daylight.headline}</span>
        <span className="daylight-sub">{daylight.detail}</span>
      </div>
      {theme === 'moon-phase' && <Moon size={14} style={{ color: 'var(--accent)' }} />}
    </div>
  );
}

export function MoonPhaseWidget() {
  const { moon } = useSolarTheme();
  // Pha trăng: 0 = trăng mới (tối), 0.5 = trăng tròn (sáng)
  const lightPct = Math.round(moon.illumination * 100);
  const isWaxing = moon.phase < 0.5;
  const offset = Math.round((1 - moon.illumination) * 100);
  return (
    <div className="moon-card" title={`${moon.name} · Sáng ${lightPct}%`}>
      <div className="moon-disc">
        <div
          style={{
            position: 'absolute', inset: 0, borderRadius: '50%',
            background: 'radial-gradient(circle at 35% 35%, #fff8dc, #fde68a)',
            clipPath: isWaxing ? `inset(0 ${offset}% 0 0)` : `inset(0 0 0 ${offset}%)`,
          }}
        />
      </div>
      <span className="moon-name">{moon.name} · {lightPct}%</span>
    </div>
  );
}

export function ThemeSwitcher() {
  const { mode, setMode, theme } = useSolarTheme();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);
  const active = THEMES.find((t) => t.id === theme);
  return (
    <div className="theme-select-wrap" ref={ref}>
      <button className="theme-chip" onClick={() => setOpen((v) => !v)} title="Chọn chủ đề ánh sáng">
        {mode === 'auto' ? <Sun size={15} color="var(--accent)" /> : <Sunrise size={15} color="var(--accent)" />}
        <span>{mode === 'auto' ? `Tự động · ${active?.label}` : active?.label}</span>
        <ChevronDown size={14} />
      </button>
      {open && (
        <div className="theme-menu">
          <button className={`theme-option ${mode === 'auto' ? 'selected' : ''}`} onClick={() => { setMode('auto'); setOpen(false); }}>
            <span className="theme-dot" style={{ background: 'linear-gradient(135deg,#fb923c,#6366f1)', color: '#fb923c' }} />
            <span>Tự động theo giờ<small>Theo mặt trời & pha trăng</small></span>
            {mode === 'auto' && <Check size={15} style={{ marginLeft: 'auto', color: 'var(--accent)' }} />}
          </button>
          {THEMES.map((t) => (
            <button key={t.id} className={`theme-option ${mode === t.id ? 'selected' : ''}`} onClick={() => { setMode(t.id as SolarThemeId); setOpen(false); }}>
              <span className="theme-dot" style={{ background: t.accent, color: t.accent }} />
              <span>{t.label}<small>{t.subtitle}</small></span>
              {mode === t.id && <Check size={15} style={{ marginLeft: 'auto', color: 'var(--accent)' }} />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function AdminMenu({ username, onLogout }: { username: string; onLogout: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [pwdOpen, setPwdOpen] = useState(false);
  const [currentPassword, setCurrent] = useState('');
  const [newPassword, setNew] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  const submitPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(''); setMessage('');
    try {
      const data = await api<{ message: string }>('/auth/password', {
        method: 'POST', body: JSON.stringify({ currentPassword, newPassword }),
      });
      setMessage(data.message);
      setCurrent(''); setNew('');
    } catch (err: any) { setError(err.message); }
  };

  return (
    <div className="admin-menu" ref={ref}>
      <button className="admin-avatar" onClick={() => setOpen((v) => !v)} title={username}>
        {username.slice(0, 1).toUpperCase()}
      </button>
      {open && (
        <div className="admin-dropdown">
          <div className="admin-name">Đăng nhập với: <b>{username}</b></div>
          <button className="dropdown-item" onClick={() => { setOpen(false); setPwdOpen(true); }}>
            <KeyRound size={15} /> Đổi mật khẩu
          </button>
          <button className="dropdown-item danger" onClick={() => { setOpen(false); void onLogout(); }}>
            <LogOut size={15} /> Đăng xuất
          </button>
        </div>
      )}
      {pwdOpen && (
        <Modal title="Đổi mật khẩu Admin" onClose={() => setPwdOpen(false)} small>
          <form onSubmit={submitPassword} style={{ display: 'grid', gap: 12 }}>
            <div className="field"><label>Mật khẩu hiện tại</label>
              <input className="input" type="password" value={currentPassword} onChange={(e) => setCurrent(e.target.value)} required />
            </div>
            <div className="field"><label>Mật khẩu mới (tối thiểu 6 ký tự)</label>
              <input className="input" type="password" value={newPassword} onChange={(e) => setNew(e.target.value)} minLength={6} required />
            </div>
            {error && <div className="toast error">{error}</div>}
            {message && <div className="toast">{message}</div>}
            <div className="form-actions">
              <button type="button" className="btn" onClick={() => setPwdOpen(false)}>Đóng</button>
              <button className="btn btn-primary" type="submit">Cập nhật</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

export function MobileMenuButton({ onClick }: { onClick: () => void }) {
  return <button className="btn icon-btn mobile-menu-btn" onClick={onClick} aria-label="Mở menu"><Menu size={18} /></button>;
}
