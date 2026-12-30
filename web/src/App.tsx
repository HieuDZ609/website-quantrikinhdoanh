import { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { api } from './lib/api';
import { ThemeProvider } from './lib/theme';
import { SunSky } from './components/SunSky';
import { Layout, logoutRequest } from './components/Layout';
import { ToastProvider } from './components/Ui';
import { Login } from './pages/Login';
import { Dashboard } from './pages/Dashboard';
import { Orders } from './pages/Orders';
import { Expenses } from './pages/Expenses';
import { Customers } from './pages/Customers';
import { Collaborators } from './pages/Collaborators';

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } } });

function Root() {
  const [username, setUsername] = useState<string | null>(null);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    api<{ username: string }>('/auth/me')
      .then((d) => setUsername(d.username))
      .catch(() => setUsername(null))
      .finally(() => setChecking(false));
  }, []);

  const onLogout = async () => {
    await logoutRequest();
    queryClient.clear();
    setUsername(null);
  };

  if (checking) {
    return <div className="login-page"><div className="login-card" style={{ textAlign: 'center' }}>☀️ Đang tải SolarAdmin…</div></div>;
  }

  return (
    <>
      <SunSky />
      {!username ? <Login onSuccess={setUsername} /> : (
        <BrowserRouter>
          <Routes>
            <Route element={<Layout username={username} onLogout={onLogout} />}>
              <Route path="/" element={<Dashboard />} />
              <Route path="/orders" element={<Orders />} />
              <Route path="/expenses" element={<Expenses />} />
              <Route path="/customers" element={<Customers />} />
              <Route path="/collaborators" element={<Collaborators />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </BrowserRouter>
      )}
    </>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <ToastProvider><Root /></ToastProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
