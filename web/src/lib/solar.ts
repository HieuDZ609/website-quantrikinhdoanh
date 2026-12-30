import SunCalc from 'suncalc';

export type SolarThemeId =
  | 'sunrise' | 'solar-noon' | 'golden-hour' | 'sunset' | 'blue-hour' | 'moon-phase';

export interface SolarConfig {
  latitude: number;
  longitude: number;
  timezone: string;
}

export const DEFAULT_SOLAR: SolarConfig = {
  latitude: 10.8231,
  longitude: 106.6297,
  timezone: 'Asia/Ho_Chi_Minh',
};

export const THEMES: Array<{ id: SolarThemeId; label: string; subtitle: string; accent: string }> = [
  { id: 'sunrise', label: 'Bình minh', subtitle: 'Nắng đầu ngày', accent: '#f97316' },
  { id: 'solar-noon', label: 'Giữa trưa', subtitle: 'Nắng rực rỡ', accent: '#0284c7' },
  { id: 'golden-hour', label: 'Giờ vàng', subtitle: 'Nắng mật ong', accent: '#d97706' },
  { id: 'sunset', label: 'Hoàng hôn', subtitle: 'Nắng cuối ngày', accent: '#e11d48' },
  { id: 'blue-hour', label: 'Giờ xanh', subtitle: 'Chạng vạng', accent: '#60a5fa' },
  { id: 'moon-phase', label: 'Đêm & Trăng', subtitle: 'Ánh trăng', accent: '#a5b4fc' },
];

const MIN = 60_000;

export function sunTimes(now: Date, cfg: SolarConfig) {
  const times = SunCalc.getTimes(now, cfg.latitude, cfg.longitude);
  return {
    dawn: times.dawn,
    sunrise: times.sunrise,
    goldenEnd: times.goldenHourEnd,
    solarNoon: times.solarNoon,
    goldenStart: times.goldenHour,
    sunset: times.sunset,
    dusk: times.dusk,
    night: times.night,
  };
}

/** Chọn chủ đề theo vị trí mặt trời thực tế tại thời điểm hiện tại. */
export function deriveTheme(now: Date, cfg: SolarConfig): SolarThemeId {
  const t = sunTimes(now, cfg);
  const ms = now.getTime();
  const valid = (d: Date) => !Number.isNaN(d.getTime());
  if (!valid(t.sunrise) || !valid(t.sunset) || !valid(t.dusk)) {
    const h = now.getHours() + now.getMinutes() / 60;
    if (h < 5.5 || h >= 20.75) return 'moon-phase';
    if (h < 7.5) return 'sunrise';
    if (h < 16) return 'solar-noon';
    if (h < 18) return 'golden-hour';
    if (h < 19.25) return 'sunset';
    return 'blue-hour';
  }
  if (ms < t.sunrise.getTime() - 30 * MIN || ms >= t.dusk.getTime() + 80 * MIN) return 'moon-phase';
  if (ms < t.sunrise.getTime() + 2 * 60 * MIN) return 'sunrise';
  if (ms < t.goldenStart.getTime() - 60 * MIN) return 'solar-noon';
  if (ms < t.sunset.getTime() - 12 * MIN) return 'golden-hour';
  if (ms < t.dusk.getTime() + 25 * MIN) return 'sunset';
  return 'blue-hour';
}

/** Vị trí mặt trời trên vòng cung (%), dùng để đặt vầng sáng & biểu tượng. */
export function sunArcPosition(now: Date, cfg: SolarConfig): { x: number; y: number; progress: number; daylight: boolean } {
  const t = sunTimes(now, cfg);
  const ms = now.getTime();
  const start = t.sunrise.getTime();
  const end = t.sunset.getTime();
  if (!Number.isNaN(start) && !Number.isNaN(end) && ms >= start && ms <= end) {
    const p = Math.min(1, Math.max(0, (ms - start) / (end - start)));
    return { x: 8 + 84 * p, y: 82 - 66 * Math.sin(Math.PI * p), progress: p, daylight: true };
  }
  // Ngoài giờ nắng: mặt trăng đi cung đêm
  const nightStart = end;
  const nightEnd = start < ms ? start + 24 * 60 * MIN : start;
  const span = nightEnd - nightStart;
  const p = span > 0 ? Math.min(1, Math.max(0, (ms - nightStart) / span)) : 0.5;
  return { x: 8 + 84 * p, y: 82 - 46 * Math.sin(Math.PI * p), progress: p, daylight: false };
}

function formatDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / MIN));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m} phút`;
  return m === 0 ? `${h} giờ` : `${h} giờ ${m} phút`;
}

export interface DaylightInfo {
  headline: string;
  detail: string;
  progress: number;
  isDaylight: boolean;
  nextLabel: string;
}

/** Thời gian còn lại của ánh sáng ban ngày (Remaining daylight). */
export function remainingDaylight(now: Date, cfg: SolarConfig): DaylightInfo {
  const t = sunTimes(now, cfg);
  const ms = now.getTime();
  const sunrise = t.sunrise.getTime();
  const sunset = t.sunset.getTime();
  const tomorrow = new Date(ms + 24 * 60 * MIN);
  const nextSunrise = SunCalc.getTimes(tomorrow, cfg.latitude, cfg.longitude).sunrise.getTime();
  const fmt = (d: Date) => new Intl.DateTimeFormat('vi-VN', { hour: '2-digit', minute: '2-digit', timeZone: cfg.timezone }).format(d);

  if (!Number.isNaN(sunrise) && !Number.isNaN(sunset)) {
    if (ms < sunrise) {
      return {
        headline: `Còn ${formatDuration(sunrise - ms)} đến bình minh`,
        detail: `Bình minh lúc ${fmt(t.sunrise)} · Hoàng hôn lúc ${fmt(t.sunset)}`,
        progress: 0, isDaylight: false, nextLabel: 'Bình minh',
      };
    }
    if (ms <= sunset) {
      return {
        headline: `Còn ${formatDuration(sunset - ms)} nắng đến hoàng hôn`,
        detail: `Bình minh ${fmt(t.sunrise)} · Hoàng hôn ${fmt(t.sunset)}`,
        progress: (ms - sunrise) / (sunset - sunrise), isDaylight: true, nextLabel: 'Hoàng hôn',
      };
    }
    return {
      headline: `Nắng đã tắt · Còn ${formatDuration(nextSunrise - ms)} đến bình minh`,
      detail: `Hoàng hôn lúc ${fmt(t.sunset)} · Bình minh mai ${fmt(new Date(nextSunrise))}`,
      progress: 1, isDaylight: false, nextLabel: 'Bình minh mai',
    };
  }
  return { headline: 'Ánh sáng theo giờ địa phương', detail: 'Chưa xác định được giờ mặt trời', progress: 0.5, isDaylight: true, nextLabel: '' };
}

const SYNODIC_MONTH = 29.530588853;
const KNOWN_NEW_MOON = Date.UTC(2000, 0, 6, 18, 14);

export interface MoonInfo {
  phase: number;       // 0..1 (0 = trăng mới, 0.5 = trăng tròn)
  illumination: number; // 0..1
  name: string;
}

export function moonPhase(now: Date): MoonInfo {
  const days = (now.getTime() - KNOWN_NEW_MOON) / 86_400_000;
  const phase = ((days % SYNODIC_MONTH) + SYNODIC_MONTH) % SYNODIC_MONTH / SYNODIC_MONTH;
  const illumination = (1 - Math.cos(2 * Math.PI * phase)) / 2;
  const names = [
    'Trăng mới', 'Trăng non', 'Thượng nguyệt', 'Trăng khuyết lên',
    'Trăng tròn', 'Trăng khuyết xuống', 'Hạ nguyệt', 'Trăng tàn',
  ];
  const name = names[Math.round(phase * 8) % 8];
  return { phase, illumination, name };
}
