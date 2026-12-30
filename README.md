# ☀️ SolarAdmin — Trang quản trị Đơn hàng & Doanh thu

Đặc tả đầy đủ xem tại [`file.md`](./file.md).

## Chạy nhanh (không cần cài PostgreSQL)

```bash
npm install
npm run dev
```

- Web: **http://localhost:5173**
- API: **http://localhost:3001**
- Lần đầu chạy: tài khoản `admin` / `admin1234` (đổi ngay trong menu góc phải).
- Dữ liệu lưu bằng **PGlite** (PostgreSQL WASM) tại `server/.data/pglite` — cùng schema/SQL với PostgreSQL thật.
- Để có dữ liệu mẫu xem biểu đồ: `SEED_DEMO=true npm run dev`.

## Chạy với PostgreSQL thật

```bash
cp .env.example .env
npm run hash-password -- "mat_khau_cua_ban"   # dán vào ADMIN_PASSWORD_HASH
# Điền DATABASE_URL vào .env
npm run dev
```

Hoặc dùng Docker Compose (app + PostgreSQL 16):

```bash
npm run hash-password -- "mat_khau_cua_ban"
# Đặt ADMIN_PASSWORD_HASH trong .env
docker compose up -d --build
```

> **HTTPS** là bắt buộc để cài PWA trên Android/iOS (dùng Caddy/Nginx reverse proxy hoặc nền tảng có TLS).

## Cấu trúc

| Thư mục | Nội dung |
|---|---|
| `server/src/schema.sql` | Schema PostgreSQL: customers, collaborators, orders, order_items, sessions, activity_logs, admin_account |
| `server/src/lib/money.ts` | Công thức Thành tiền & Doanh thu |
| `server/src/routes/` | API auth, customers, collaborators, orders, dashboard (biểu đồ tuần/tháng/năm) |
| `web/src/styles/theme.css` | 6 chủ đề ánh sáng + hiệu ứng nắng |
| `web/src/lib/solar.ts` | Tính bình minh/hoàng hôn, remaining daylight, pha trăng |
| `web/src/pages/` | Login, Dashboard, Orders, Customers, Collaborators |
| `web/public/` | PWA manifest, service worker, icon PNG |

## Chủ đề ánh sáng

Tự đổi theo giờ mặt trời (mặc định TP.HCM, cấu hình `APP_LATITUDE`/`APP_LONGITUDE`):
`Bình minh` → `Giữa trưa` → `Giờ vàng` → `Hoàng hôn` → `Giờ xanh` → `Đêm & Pha trăng`.
Có thể chọn thủ công từ thanh trên cùng; widget **Remaining daylight** và **Pha trăng** cập nhật tự động.

## Kiểm thử

```bash
npm test
npm run build
```
