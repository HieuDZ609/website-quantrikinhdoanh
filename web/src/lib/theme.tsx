import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  DEFAULT_SOLAR, deriveTheme, moonPhase, remainingDaylight, sunArcPosition,
  sunTimes, type DaylightInfo, type MoonInfo, type SolarConfig, type SolarThemeId, THEMES,
} from './solar';

type ThemeMode = 'auto' | SolarThemeId;

interface ThemeContextValue {
  mode: ThemeMode;
  setMode: (mode: ThemeMode) => void;
  theme: SolarThemeId;
  config: SolarConfig;
  daylight: DaylightInfo;
  moon: MoonInfo;
  now: Date;
  sun: { x: number; y: number; progress: number; daylight: boolean };
  sunTimes: ReturnType<typeof sunTimes>;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function readMode(): ThemeMode {
  try {
    const saved = localStorage.getItem('solar_theme_mode');
    if (saved === 'auto' || THEMES.some((t) => t.id === saved)) return saved as ThemeMode;
  } catch { /* ignore */ }
  return 'auto';
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<ThemeMode>(readMode);
  const [config, setConfig] = useState<SolarConfig>(DEFAULT_SOLAR);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    fetch('/api/auth/config')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) setConfig({
          latitude: Number(data.latitude) || DEFAULT_SOLAR.latitude,
          longitude: Number(data.longitude) || DEFAULT_SOLAR.longitude,
          timezone: data.timezone || DEFAULT_SOLAR.timezone,
        });
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const setMode = (next: ThemeMode) => {
    setModeState(next);
    try { localStorage.setItem('solar_theme_mode', next); } catch { /* ignore */ }
  };

  const autoTheme = useMemo(() => deriveTheme(now, config), [now, config]);
  const theme = mode === 'auto' ? autoTheme : mode;
  const daylight = useMemo(() => remainingDaylight(now, config), [now, config]);
  const moon = useMemo(() => moonPhase(now), [now]);
  const sun = useMemo(() => sunArcPosition(now, config), [now, config]);
  const times = useMemo(() => sunTimes(now, config), [now, config]);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme;
    root.style.setProperty('--sun-x', `${sun.x}%`);
    root.style.setProperty('--sun-y', `${sun.y}%`);
    root.style.setProperty('--day-progress', String(Math.round(sun.progress * 100)));
    const active = THEMES.find((t) => t.id === theme);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta && active) meta.setAttribute('content', active.accent);
  }, [theme, sun]);

  const value: ThemeContextValue = { mode, setMode, theme, config, daylight, moon, now, sun, sunTimes: times };
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useSolarTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useSolarTheme phải dùng trong ThemeProvider');
  return ctx;
}
