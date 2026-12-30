import { useState } from 'react';
import { Eye, EyeOff, Sun, Lock, User } from 'lucide-react';
import { api } from '../lib/api';
import { useSolarTheme } from '../lib/theme';

export function Login({ onSuccess }: { onSuccess: (username: string) => void }) {
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const { daylight, moon } = useSolarTheme();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const data = await api<{ username: string }>('/auth/login', {
        method: 'POST', body: JSON.stringify({ username, password }),
      });
      onSuccess(data.username);
    } catch (err: any) {
      setError(err.message ?? 'Đăng nhập thất bại');
    } finally { setBusy(false); }
  };

  return (
    <div className="login-page">
      <div className="login-card">
        <div className="login-hero">
          <div className="login-emblem"><Sun size={34} /></div>
          <div className="login-title">SolarAdmin</div>
          <div className="login-sub">{daylight.headline} · {moon.name}</div>
        </div>
        <form className="login-form" onSubmit={submit}>
          <div className="field">
            <label>Tài khoản Admin</label>
            <div style={{ position: 'relative' }}>
              <User size={16} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
              <input className="input" style={{ paddingLeft: 38 }} value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required autoFocus />
            </div>
          </div>
          <div className="field">
            <label>Mật khẩu</label>
            <div className="password-wrap">
              <Lock size={16} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
              <input className="input" style={{ paddingLeft: 38 }} type={show ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
              <button type="button" className="password-toggle" onClick={() => setShow((v) => !v)} aria-label="Hiện/ẩn mật khẩu">
                {show ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
          </div>
          {error && <div className="toast error">{error}</div>}
          <button className="btn btn-primary" style={{ padding: '12px 16px', fontSize: 14 }} disabled={busy} type="submit">
            {busy ? 'Đang đăng nhập…' : 'Đăng nhập'}
          </button>
        </form>
        <div className="login-note">
          Khu vực quản trị nội bộ · Chỉ dành cho Admin<br />
          Lần đầu chạy local: <b>admin</b> / <b>admin1234</b> (đổi mật khẩu ngay sau khi đăng nhập)
        </div>
      </div>
    </div>
  );
}
