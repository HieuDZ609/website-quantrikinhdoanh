import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { ClipboardList, LayoutDashboard, Users, UserCheck, WifiOff, Sun, Wallet } from 'lucide-react';
import { api } from '../lib/api';
import { AdminMenu, DaylightWidget, MobileMenuButton, MoonPhaseWidget, ThemeSwitcher } from './SolarWidgets';

const NAV = [
  { to: '/', label: 'Tổng quan', icon: LayoutDashboard, end: true },
  { to: '/orders', label: 'Đơn hàng', icon: ClipboardList },
  { to: '/expenses', label: 'Chi tiêu', icon: Wallet },
  { to: '/customers', label: 'Khách hàng', icon: Users },
  { to: '/collaborators', label: 'Cộng tác viên', icon: UserCheck },
];

const TITLES: Record<string, string> = {
  '/': 'Tổng quan & Doanh thu',
  '/orders': 'Quản lý Đơn hàng',
  '/expenses': 'Quản lý Chi tiêu',
  '/customers': 'Quản lý Khách hàng',
  '/collaborators': 'Quản lý Cộng tác viên',
};

export function Layout({ username, onLogout }: { username: string; onLogout: () => Promise<void> }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [offline, setOffline] = useState(!navigator.onLine);
  const location = useLocation();

  useEffect(() => {
    const on = () => setOffline(false);
    const off = () => setOffline(true);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);
  useEffect(() => setSidebarOpen(false), [location.pathname]);

  return (
    <div className="app-shell">
      {sidebarOpen && <div className="sidebar-backdrop" onClick={() => setSidebarOpen(false)} />}
      <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="brand">
          <div className="brand-icon"><Sun size={22} /></div>
          <div>
            <div className="brand-title">SolarAdmin</div>
            <div className="brand-sub">Quản trị đơn hàng & doanh thu</div>
          </div>
        </div>
        <nav className="nav">
          {NAV.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
              <Icon size={18} /> {label}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-footer">
          Ánh sáng thay đổi theo thời gian trong ngày.<br />
          Chỉ Admin có quyền truy cập.
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <MobileMenuButton onClick={() => setSidebarOpen(true)} />
          <div className="topbar-title">{TITLES[location.pathname] ?? 'SolarAdmin'}</div>
          <div className="topbar-right">
            <DaylightWidget />
            <MoonPhaseWidget />
            <ThemeSwitcher />
            <AdminMenu username={username} onLogout={onLogout} />
          </div>
        </header>
        {offline && (
          <div style={{ padding: '10px 28px', background: 'rgba(225,29,72,0.12)', color: '#e11d48', fontSize: 13, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
            <WifiOff size={16} /> Đang offline — cần kết nối để thêm/sửa dữ liệu (dữ liệu luôn lưu trên PostgreSQL).
          </div>
        )}
        <main className="content"><Outlet /></main>
      </div>
    </div>
  );
}

export async function logoutRequest() {
  try { await api('/auth/logout', { method: 'POST' }); } catch { /* vẫn chuyển về login */ }
}
