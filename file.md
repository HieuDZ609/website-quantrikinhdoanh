# Đặc tả yêu cầu — Hệ thống quản trị Đơn hàng & Doanh thu

> Phiên bản: 1.1 | Ngôn ngữ giao diện: Tiếng Việt | Tiền tệ: VND (đồng, làm tròn đến đồng)
> Phạm vi: **Trang web chỉ dùng để quản trị/quản lý nội bộ**, không có trang bán hàng công khai, không cho khách hàng/CTV đăng nhập.

---

## 1. Tổng quan

Xây dựng ứng dụng web quản trị duy nhất dành cho **Admin (Boss)**, dùng để quản lý Khách hàng, Cộng tác viên (CTV), Đơn hàng và theo dõi Doanh thu sau hoa hồng CTV.

**Yêu cầu nền tảng (theo xác nhận):**
- Giao diện đẹp, hiện đại, thân thiện, responsive, **lấy cảm hứng từ ánh sáng mặt trời & mặt trăng** (chi tiết mục 5.1).
- Frontend: **React + TypeScript**.
- Cơ sở dữ liệu: **PostgreSQL**.
- **PWA**: cài đặt được như ứng dụng trên Android, iOS, máy tính bảng và PC (trình duyệt desktop).
- Chạy trên môi trường có HTTPS (bắt buộc để cài PWA trên iOS/Android).

**Đối tượng sử dụng:**
| Vai trò | Đăng nhập | Quyền |
|---|---|---|
| Admin (Boss) | Có (duy nhất) | Toàn quyền thêm/sửa/xóa/Xem mọi dữ liệu, đổi mật khẩu, chọn chủ đề giao diện |
| Cộng tác viên | Không | Chỉ là dữ liệu được chọn khi lập đơn, dùng để tính hoa hồng |
| Khách hàng | Không | Chỉ là dữ liệu quản lý |

---

## 2. Mô hình dữ liệu (PostgreSQL)

### 2.1. `customers` — Khách hàng

| Trường | Kiểu | Bắt buộc | Mô tả |
|---|---|---|---|
| `id` | `bigserial` PK | ✓ | Khóa nội bộ |
| `code` | `varchar(32)` UNIQUE | ✓ | **Mã khách hàng** (tự sinh `KH-0001`, cho phép sửa) |
| `name` | `varchar(255)` | ✓ | **Tên khách hàng** |
| `address` | `text` | | **Địa chỉ** |
| `phone` | `varchar(32)` | | **Số điện thoại** (không bắt buộc unique) |
| `note` | `text` | | **Ghi chú** |
| `created_at`, `updated_at` | `timestamptz` | ✓ | Tạo / cập nhật |
| `deleted_at` | `timestamptz` | | Xóa mềm (giữ lịch sử đơn) |

### 2.2. `collaborators` — Cộng tác viên

| Trường | Kiểu | Bắt buộc | Mô tả |
|---|---|---|---|
| `id` | `bigserial` PK | ✓ | Khóa nội bộ |
| `code` | `varchar(32)` UNIQUE | ✓ | **Mã CTV** (VD: `CTV-A`, `CTV-B`, `BOSS`) |
| `name` | `varchar(255)` | ✓ | **Tên CTV** |
| `commission_rate` | `numeric(5,2)` | ✓ | **Hoa hồng (%)**, `0 <= rate <= 100` |
| `is_boss` | `boolean` | ✓ | Đánh dấu Boss; luôn có `commission_rate = 0` |
| `active` | `boolean` | ✓ | Đang hợp tác hay ngưng (đơn cũ vẫn hiển thị đúng) |
| `created_at`, `updated_at`, `deleted_at` | `timestamptz` | | Quản lý & xóa mềm |

**Ràng buộc:** Không cho xóa CTV đã phát sinh đơn (chỉ cho ngưng hợp tác `active = false`); không cho xóa/sửa hoa hồng của bản ghi Boss khỏi 0%.

### 2.3. `orders` — Đơn hàng

| Trường | Kiểu | Bắt buộc | Mô tả |
|---|---|---|---|
| `id` | `bigserial` PK | ✓ | Khóa nội bộ |
| `code` | `varchar(32)` UNIQUE | ✓ | **Mã đơn** (tự sinh `DH-YYYYMMDD-XXXX`, cho phép sửa) |
| `customer_id` | `bigint` FK → `customers.id` | ✓ | Liên kết khách (giao diện hiển thị **mã khách + tên khách**) |
| `order_date` | `date` | ✓ | **Ngày đặt hàng** (mặc định hôm nay; cũng là mốc ghi nhận doanh thu trên biểu đồ) |
| `collaborator_id` | `bigint` FK → `collaborators.id` | ✓ | **Người ghi** (CTV A, CTV B, Boss, ...) |
| `commission_rate_snapshot` | `numeric(5,2)` | ✓ | Bản sao tỉ lệ hoa hồng của CTV **tại thời điểm lập đơn** |
| `discount_amount` | `numeric(14,2)` | ✓ | **Số tiền ưu đãi** (mặc định `0`, `>= 0`, `<= tổng tiền hàng`) |
| `discount_note` | `text` | | **Ghi chú ưu đãi** (chuỗi tự do, VD: "khách cũ", "tặng ship") |
| `subtotal_amount` | `numeric(14,2)` | ✓ | Tổng tiền hàng = `SUM(order_items.line_total)` |
| `total_amount` | `numeric(14,2)` | ✓ | **Thành tiền** = `MAX(0, subtotal_amount - discount_amount)` |
| `payment_status` | `enum` | ✓ | **Tình trạng đơn / thanh toán** |
| `shipping_status` | `enum` | ✓ | **Tình trạng vận chuyển** |
| `revenue` | `numeric(14,2)` NULL | | **Doanh thu** (xem công thức mục 3; `NULL` khi chưa đủ điều kiện) |
| `completed_at` | `timestamptz` NULL | | Thời điểm chốt `PAID_FULL + DONE` (dùng để tự chuyển sang tab «Đã hoàn thành» sau 1 ngày) |
| `note` | `text` | | **Note / ghi chú đơn** |
| `created_at`, `updated_at`, `deleted_at` | `timestamptz` | | Quản lý & xóa mềm |

**Enum `payment_status` (Tình trạng thanh toán):**
| Giá trị | Hiển thị | Ý nghĩa |
|---|---|---|
| `UNPAID` | Chưa cọc | Chưa thu tiền |
| `DEPOSIT_30` | Cọc 30% | Đã cọc khoảng 30% Thành tiền |
| `DEPOSIT_50` | Cọc 50% | Đã cọc khoảng 50% Thành tiền |
| `PAID_FULL` | Thanh toán full | Đã thu đủ Thành tiền |

> Theo xác nhận: **không lưu số tiền cọc/thực thu**, trạng thái chỉ là nhãn do Admin chuyển tay; 30%/50% mang nghĩa mô tả mức cọc tương ứng tỉ lệ của Thành tiền.

**Enum `shipping_status` (Tình trạng vận chuyển):**
| Giá trị | Hiển thị |
|---|---|
| `NOT_ORDERED` | Chưa order |
| `ORDERED` | Đã order |
| `SHIPPING` | Đang vận chuyển |
| `DELIVERED` | Đã nhận hàng |
| `DONE` | Đã xong |

### 2.4. `order_items` — Dòng sản phẩm trong đơn

| Trường | Kiểu | Bắt buộc | Mô tả |
|---|---|---|---|
| `id` | `bigserial` PK | ✓ | Khóa nội bộ |
| `order_id` | `bigint` FK → `orders.id` ON DELETE CASCADE | ✓ | Đơn chứa dòng này |
| `product_name` | `varchar(255)` | ✓ | **Tên sản phẩm** (nhập tự do, không có bảng danh mục sản phẩm) |
| `quantity` | `numeric(12,2)` / `integer` | ✓ | **Số lượng** (`> 0`; mặc định số nguyên dương) |
| `unit_price` | `numeric(14,2)` | ✓ | **Đơn giá** (`>= 0`, lưu cố định tại thời điểm đặt hàng) |
| `line_total` | `numeric(14,2)` | ✓ | `quantity * unit_price` (tự tính) |

> Một đơn có **nhiều dòng sản phẩm** (1-N). Không quản lý bảng sản phẩm riêng; tên và đơn giá được nhập tự do trên từng dòng khi lập đơn.

### 2.5. `activity_logs` — Nhật ký thao tác (bổ sung)

`id`, `actor`, `action` (CREATE/UPDATE/DELETE/LOGIN), `entity_type`, `entity_id`, `before_data` (jsonb), `after_data` (jsonb), `created_at`. Dùng để truy vết các thay đổi làm ảnh hưởng đến tiền/doanh thu.

### 2.6. Sơ đồ quan hệ

```mermaid
erDiagram
    CUSTOMERS ||--o{ ORDERS : "đặt"
    COLLABORATORS ||--o{ ORDERS : "ghi / nhận hoa hồng"
    ORDERS ||--|{ ORDER_ITEMS : "chứa"
    CUSTOMERS {
        bigint id PK
        varchar code UK "Mã khách"
        varchar name "Tên khách"
        text address "Địa chỉ"
        varchar phone "SĐT"
        text note "Note"
    }
    COLLABORATORS {
        bigint id PK
        varchar code UK "Mã CTV"
        varchar name "Tên CTV"
        numeric commission_rate "Hoa hồng %"
        boolean is_boss
    }
    ORDERS {
        bigint id PK
        varchar code UK "Mã đơn"
        bigint customer_id FK
        date order_date "Ngày đặt"
        bigint collaborator_id FK "Người ghi"
        numeric commission_rate_snapshot "Snapshot hoa hồng"
        numeric discount_amount "Ưu đãi (số)"
        text discount_note "Ưu đãi (ghi chú)"
        numeric subtotal_amount "Tổng tiền hàng"
        numeric total_amount "Thành tiền"
        enum payment_status "Tình trạng thanh toán"
        enum shipping_status "Tình trạng vận chuyển"
        numeric revenue "Doanh thu"
        text note "Note"
    }
    ORDER_ITEMS {
        bigint id PK
        bigint order_id FK
        varchar product_name "Tên SP"
        numeric quantity "Số lượng"
        numeric unit_price "Đơn giá"
        numeric line_total "Thành tiền dòng"
    }
```

**Index đề xuất:** `orders(order_date)`, `orders(customer_id)`, `orders(collaborator_id)`, `orders(payment_status, shipping_status)`, `customers(code)`, `collaborators(code)`, `order_items(order_id)`.

---

## 3. Quy tắc nghiệp vụ & Công thức tính tiền

### 3.1. Thành tiền
```
Tổng tiền hàng  = Σ (số lượng_i × đơn giá_i)
Thành tiền      = MAX(0, Tổng tiền hàng - Số tiền ưu đãi)
```
- Ưu đãi được **tách thành 2 trường**: `discount_amount` (số tiền, dùng để trừ) và `discount_note` (chuỗi ghi chú tự do). Giao diện hiển thị cả hai; nếu nhập số tiền ưu đãi lớn hơn tổng tiền hàng thì báo lỗi/chặn lưu.
- Thành tiền **tự động tính**, không cho nhập tay; tất cả các giá trị làm tròn đến **đồng** (VND).

### 3.2. Điều kiện hiển thị Doanh thu
Doanh thu **chỉ được tính và hiển thị** khi **đồng thời** thỏa:
1. `payment_status = PAID_FULL` (**Thanh toán full**), **VÀ**
2. `shipping_status = DONE` (**Đã xong**).

Mọi trường hợp khác: cột Doanh thu hiển thị `—` (không có số), `revenue = NULL`, **không được tính vào tổng doanh thu** ở Dashboard và các biểu đồ.

### 3.3. Công thức Doanh thu
```
Hoa hồng CTV  = Thành tiền × (commission_rate_snapshot / 100)
Doanh thu     = Thành tiền - Hoa hồng CTV
              = Thành tiền × (1 - commission_rate_snapshot / 100)
```
- **Boss có hoa hồng 0%** ⇒ `Doanh thu = Thành tiền` (nhận đầy đủ).
- Tỉ lệ hoa hồng lấy theo **bản sao tại thời điểm lập đơn**, nên việc chỉnh sửa tỉ lệ hoa hồng của CTV về sau **không làm thay đổi doanh thu của đơn cũ**.
- Doanh thu ở đây là phần Admin/Boss thực nhận sau khi trừ hoa hồng CTV; **không trừ** các chi phí khác (vốn hàng, phí ship,...) vì không có dữ liệu nào cho các khoản đó.

### 3.4. Ví dụ minh họa
| Dòng | Tên SP | SL | Đơn giá | Tính dòng |
|---|---|---:|---:|---:|
| 1 | Áo thun | 2 | 300.000 | 600.000 |
| 2 | Quần jeans | 1 | 500.000 | 500.000 |

- Tổng tiền hàng: `1.100.000`
- Ưu đãi: `100.000` — ghi chú `"khách cũ"` ⇒ **Thành tiền = 1.000.000**
- Nếu người ghi là `CTV A` (hoa hồng 10%): hoa hồng `100.000` ⇒ **Doanh thu = 900.000** *(chỉ hiển thị khi Thanh toán full + Đã xong)*
- Nếu người ghi là `Boss` (hoa hồng 0%): **Doanh thu = 1.000.000**
- Nếu đơn mới `Cọc 30%` + `Đang vận chuyển`: **Doanh thu = `—`**

### 3.5. Quy tắc dữ liệu khác
- **Mã tự động điền sẵn khi mở form mới** (vẫn cho phép Admin chỉnh sửa, phải duy nhất, **không tái sử dụng mã đã xóa**):
  - Khách hàng: `KH-0001` → `KH-9999`
  - Cộng tác viên: `CTV-0001` → `CTV-9999`
  - Đơn hàng: `DH-YYYYMMDD-0001` → `DH-YYYYMMDD-9999` (theo ngày hôm nay tại `APP_TIMEZONE`), ngày đặt mặc định cùng ngày với mã.
- Không cho xóa cứng khách/CTV/đơn đã có lịch sử; dùng **xóa mềm** (`deleted_at`). Đơn đã xóa nằm ở tab **«Đơn hàng bị xóa»**, có nút **Khôi phục**.
- **Tab «Đã hoàn thành»**: đơn có `Thanh toán full` + `Đã xong` ghi nhận `completed_at`; **sau 1 ngày** kể từ thời điểm chốt thì tự động chuyển từ tab «Đơn hàng» sang tab «Đã hoàn thành». Khi bật «Chỉ đơn có doanh thu» thì hiển thị **tất cả** đơn có doanh thu, không bị giới hạn bởi mốc 1 ngày (và tự bỏ bộ lọc trạng thái còn dính).
- **Bộ lọc gộp**: «Chưa thanh toán full» = Chưa cọc + Cọc 30% + Cọc 50%; «Chưa xong» = tất cả trừ Đã xong.
- Cho phép sửa đơn (kể cả đơn đã chốt doanh thu) nhưng phải **xác nhận** và **ghi nhật ký thao tác**; sau khi sửa, các trường tính toán (`subtotal`, `total`, `revenue`, `completed_at`) được tính lại tự động, biểu đồ cập nhật theo.
- Ngày đặt hàng mặc định là ngày hôm nay, cho phép chọn ngày khác.

---

## 4. Chức năng chi tiết theo màn hình

### 4.1. Đăng nhập / Đăng xuất (chỉ Admin)
- Màn hình đăng nhập: tài khoản + mật khẩu, nút hiện/ẩn mật khẩu, thông báo lỗi rõ ràng, giới hạn số lần thử sai (rate limit), nền đăng nhập áp dụng hiệu ứng ánh sáng/theo chủ đề hiện tại.
- **Chỉ 1 tài khoản Admin** (cấu hình qua biến môi trường `ADMIN_USERNAME`, `ADMIN_PASSWORD_HASH`; mật khẩu băm bằng Argon2/bcrypt). Không có tính năng đăng ký, không có vai trò khác.
- Phiên đăng nhập dùng `httpOnly + Secure + SameSite=Strict` cookie (hoặc JWT trong httpOnly cookie), có thời hạn; hết hạn tự chuyển về trang đăng nhập.
- **Mọi route/API** (trừ `/login`) đều kiểm tra xác thực; chặn truy cập trái phép.
- Chức năng **đổi mật khẩu Admin**, **chọn chủ đề ánh sáng** và **đăng xuất** trong menu góc phải.

### 4.2. Dashboard / Tổng quan *(bổ sung)*
- Thẻ chỉ số: **Tổng doanh thu** (tổng `revenue` của các đơn đủ điều kiện), tổng số đơn, số đơn chưa đủ điều kiện doanh thu, số khách hàng, số CTV.
- **Thẻ «Cần giao hàng» và «Cần thu tiền» có thể click**: chuyển sang màn hình Đơn hàng với bộ lọc tương ứng được áp sẵn (`PAID_FULL + NOT_DONE` / `NOT_PAID_FULL + DONE`).
- **Khu vực biểu đồ doanh thu** (chi tiết mục 4.7): theo tuần (T2–CN), theo tháng, theo năm, có **nhãn số tiền trên đầu mỗi cột**.
- Phân bố đơn theo tình trạng thanh toán & vận chuyển; doanh thu theo CTV.
- Danh sách nhanh **Đơn hàng gần đây**: click vào một dòng để mở **chi tiết đơn hàng**; từ chi tiết đơn có thể click tên khách để mở **chi tiết khách hàng** (và ngược lại, click mã đơn trong chi tiết khách để xem đơn).

### 4.3. Quản lý Khách hàng
- Danh sách hiển thị: **mã, tên, địa chỉ, sđt, note**, số đơn đã đặt, ngày tạo.
- Tìm kiếm theo mã/tên/sđt; lọc; phân trang.
- Thêm / Sửa / Xóa mềm với form xác thực (tên bắt buộc, mã duy nhất, định dạng sđt Việt Nam nếu có).
- Nút "Tạo đơn" từ một khách hàng ⇒ mở form lập đơn đã chọn sẵn khách đó *(tiện ích bổ sung)*.

### 4.4. Quản lý Cộng tác viên
- Danh sách hiển thị: **mã, tên, hoa hồng (%)**, trạng thái hợp tác, số đơn đã ghi, tổng doanh thu phát sinh.
- Thêm / Sửa / Ngưng hợp tác. Mặc định có sẵn bản ghi **Boss** với hoa hồng `0%`; không thể xóa hoặc đổi hoa hồng của Boss.
- Cảnh báo khi chỉnh sửa hoa hồng: chỉ áp dụng cho đơn mới, không đổi đơn cũ *(do dùng snapshot)*.

### 4.5. Quản lý Chi tiêu *(bổ sung)*
- Tab **Chi tiêu** trên menu: ghi các khoản chi phát sinh (nhập hàng/vốn, ship, đóng gói, thuê kho, lương, marketing, điện nước, hoa hồng/thưởng ngoài, khác…).
- Trường: mã chi tự sinh `CP-YYYYMMDD-xxxx` (không tái sử dụng), ngày chi, nhóm chi, nội dung, số tiền (₫), người nhận/bên nhận, mã đơn liên quan (tuỳ chọn), ghi chú.
- Lọc theo nội dung/người nhận/mã, nhóm chi, khoảng ngày; xuất CSV; xóa mềm & khôi phục.
- **Khoản chi chỉ để theo dõi, không tự động trừ vào Doanh thu đơn** (Doanh thu vẫn = Thành tiền − hoa hồng CTV theo quy tắc hiện có). Tổng chi hiển thị trên Dashboard và trang Chi tiêu.

### 4.6. Quản lý Đơn hàng (màn hình chính)

**a) Danh sách đơn (bảng):**
Các cột: Mã đơn | Mã khách + Tên khách | Ngày đặt | Sản phẩm (tóm tắt `Tên × SL`, có tooltip/hiện đầy đủ khi bấm xem) | Ưu đãi (số + ghi chú) | Thành tiền | Người ghi (tên CTV + % hoa hồng) | Tình trạng thanh toán (badge màu) | Tình trạng vận chuyển (badge màu) | **Doanh thu** | Note | Thao tác.

- **Cột Doanh thu**: chỉ hiện số tiền khi `Thanh toán full` **và** `Đã xong`; các đơn khác hiện `—`.
- **3 tab**: `Đơn hàng` | `Đã hoàn thành` (sau 1 ngày kể từ lúc chốt) | `Đơn hàng bị xóa` (có khôi phục). Bộ lọc được lưu trên URL để quay lại đúng ngữ cảnh.
- Bộ lọc: khoảng ngày đặt, khách hàng, người ghi (CTV), tình trạng thanh toán (có **«Chưa thanh toán full»** gộp 3 trạng thái chưa full), tình trạng vận chuyển (có **«Chưa xong»** gồm tất cả trừ Đã xong), «Chỉ đơn có doanh thu (tất cả)».
- Tìm kiếm: mã đơn, mã/tên khách, tên sản phẩm, ghi chú.
- **Click vào tên khách hàng** trong danh sách ⇒ mở chi tiết khách hàng (thông tin mã/tên/sđt/địa chỉ/note + danh sách đơn, click đơn để xem chi tiết đơn).
- Thao tác: Xem chi tiết, Sửa, Xóa mềm (có xác nhận), Khôi phục đơn đã xóa.
- *(Bổ sung)* Xuất danh sách ra CSV/Excel với cùng bộ lọc; In/Xem phiếu đơn.

**b) Form thêm / sửa đơn:**
1. **Thông tin chung**: Mã đơn (tự gợi ý, sửa được), Ngày đặt hàng, Khách hàng (ô chọn tìm theo mã/tên + nút "Thêm khách nhanh" ngay trong form), **Người ghi** (chọn CTV, hiển thị % hoa hồng tương ứng).
2. **Danh sách sản phẩm** (có thể thêm/xóa nhiều dòng): Tên sản phẩm (nhập tự do), Số lượng, Đơn giá, Thành tiền dòng (tự tính). Nút "+ Thêm sản phẩm".
3. **Ưu đãi**: `Số tiền ưu đãi` (số) + `Ghi chú ưu đãi` (chuỗi tự do).
4. **Tổng kết tự tính (chỉ đọc)**: Tổng tiền hàng → − Ưu đãi → **Thành tiền**.
5. **Trạng thái**: Tình trạng thanh toán (Chưa cọc / Cọc 30% / Cọc 50% / Thanh toán full), Tình trạng vận chuyển (Chưa order / Đã order / Đang vận chuyển / Đã nhận hàng / Đã xong).
6. **Note** (ghi chú đơn tự do).
7. **Xem trước Doanh thu**: chỉ hiển thị khi đã chọn `Thanh toán full` + `Đã xong`, kèm dòng giải thích `Thành tiền − Hoa hồng CTV (x%) = Doanh thu`. Khi chưa đủ điều kiện, hiện ghi chú "Doanh thu sẽ hiển thị khi đã thanh toán full và đã xong".
8. Nút Lưu / Hủy; kiểm tra dữ liệu đầu vào trước khi gửi; hiển thị toast thành công/lỗi.

**c) Trang chi tiết đơn:**
Hiển thị toàn bộ thông tin, bảng dòng sản phẩm, các khoản tính tiền, trạng thái, note, doanh thu (nếu đủ điều kiện) và lịch sử thay đổi gần nhất *(từ `activity_logs`)*.

### 4.7. Biểu đồ doanh thu theo Tuần / Tháng / Năm *(bổ sung)*

Nằm trên Dashboard, có thanh chọn kỳ **`Theo tuần` | `Theo tháng` | `Theo năm`** và bộ lọc **CTV** (`Tất cả` / từng CTV).

**Nguồn dữ liệu chung (bắt buộc):** chỉ lấy các đơn có `payment_status = PAID_FULL` **và** `shipping_status = DONE`, tức `revenue IS NOT NULL`; mốc thời gian ghi nhận là **`order_date`** của đơn. Mỗi điểm dữ liệu hiển thị `Doanh thu` (chính), kèm tooltip: số đơn, tổng Thành tiền, tổng Hoa hồng CTV, Doanh thu.

| Chế độ | Cách nhóm & hiển thị | Điều hướng |
|---|---|---|
| **Theo tuần** | **7 cột cố định theo thứ tự Thứ 2 → Chủ nhật** (`T2, T3, T4, T5, T6, T7, CN`) của tuần đang chọn; mỗi cột = tổng `revenue` các đơn có `order_date` rơi vào ngày đó. Hiện thêm khoảng ngày của tuần (vd `28/12/2026 – 03/01/2027`) và tổng doanh thu tuần. | Nút `← Tuần trước` / `Tuần sau →`, nút `Về tuần hiện tại`; mặc định tuần hiện tại (bắt đầu Thứ 2) |
| **Theo tháng** | **12 cột `Tháng 1` … `Tháng 12`** của năm đang chọn; mỗi cột = tổng `revenue` trong tháng đó. Hiện tổng năm và tháng cao nhất. | Chọn năm (dropdown / `← Năm trước` / `Năm sau →`), mặc định năm hiện tại |
| **Theo năm** | Một cột cho **mỗi năm có phát sinh doanh thu** (vd `2024, 2025, 2026`, sắp tăng dần); mỗi cột = tổng `revenue` cả năm. Hiện tổng toàn bộ và năm cao nhất. | Không cần điều hướng; tự mở rộng khi có năm mới |

**Yêu cầu trình bày & tương tác:**
- Dạng **biểu đồ cột** (Recharts hoặc Chart.js), màu cột lấy từ **palette của chủ đề ánh sáng đang dùng** (nắng vàng/cam ở Golden hour & Sunset; xanh ngọc/xanh dương ở Solar noon; xanh dương/tím nhạt ở Blue hour & Moon phase), có gradient nhẹ và hiệu ứng phát sáng phù hợp với "ánh nắng đẹp".
- Khi `doanh thu = 0` trong kỳ: vẫn hiện cột `0` mờ + trạng thái rỗng thân thiện ("Chưa có đơn đủ điều kiện doanh thu trong kỳ này").
- Hiển thị **nhãn số tiền rút gọn trên đầu mỗi cột** (`900k`, `1,9 triệu`), số tiền định dạng rút gọn trên trục (`900k`, `1,2tr`) và số đầy đủ khi hover; có nút **Xuất CSV** đúng kỳ & bộ lọc CTV đang xem.
- Responsive: trên mobile giữ đủ 7 cột T2–CN bằng cách thu gọn nhãn & cuộn ngang nhẹ; không cắt mất ngày.
- API tổng hợp do nhóm theo `date_trunc('week', order_date)` (**tuần bắt đầu Thứ 2**), `date_trunc('month', ...)`, `date_trunc('year', ...)` phía PostgreSQL để đảm bảo chính xác múi giờ.

---

## 5. Giao diện & Trải nghiệm (UI/UX)

### 5.1. Hệ thống chủ đề theo chu kỳ Ánh sáng (Solar Theme) *(bổ sung)*

Giao diện lấy cảm hứng từ **hành trình mặt trời trong ngày và pha mặt trăng**, với **ánh nắng đẹp, mềm, ấm** nhưng vẫn đảm bảo đọc dữ liệu quản trị rõ ràng (độ tương phản đạt WCAG AA; lớp ánh sáng nằm ở nền/viền/glow, **không đè lên chữ và số liệu**).

| Chủ đề | Tên hiển thị | Khung giờ mặc định* | Cảm giác & bảng màu gợi ý |
|---|---|---|---|
| `sunrise` | Bình minh | 05:00 – 07:00 | Hồng phấn → cam nhạt → vàng sữa; nắng đầu ngày dịu nhẹ, hồng đào `#FFB4A2`, vàng `#FCD34D` |
| `solar-noon` | Giữa trưa | 11:00 – 14:30 | Trời xanh trong, trắng tinh, nắng rực rỡ; `#E0F2FE` → `#FFFFFF`, nhấn xanh dương `#0284C7` + vàng nắng `#F59E0B` |
| `golden-hour` | Giờ vàng | 16:00 – 18:00 | Vàng mật ong → cam ấm, tia nắng xiên dài, bóng mềm, lấp lánh nhẹ; `#FDE68A`, `#FDBA74`, nhấn `#D97706` |
| `sunset` | Hoàng hôn | 18:00 – 19:15 | Cam đỏ chuyển tím hồng, ánh nắng cuối ngày; `#FCA5A5` → `#C084FC`, nhấn `#E11D48` |
| `blue-hour` | Giờ xanh | 19:15 – 20:45 | Xanh coban đậm chuyển tím, nền tối, chữ sáng, ánh sáng dịu; `#1E3A8A` → `#312E81`, nhấn `#60A5FA` |
| `moon-phase` | Đêm & Pha trăng | 20:45 – 05:00 | Nền đêm xanh than, sao mỏng, **mặt trăng hiển thị đúng pha trăng theo ngày**, nhấn `#A5B4FC` |

> *Khung giờ là mặc định, có thể tinh chỉnh theo vĩ độ/mùa (thông số `APP_LATITUDE`, `APP_LONGITUDE`, mặc định TP. Hồ Chí Minh `10.82°N, 106.63°E`, múi giờ `Asia/Ho_Chi_Minh`). Các khoảng thời gian giữa các khung (07:00–11:00 sáng, 14:30–16:00 chiều) dùng biến thể nắng sáng / nắng chiều mượt mà nối tiếp giữa các chủ đề, không bị giật màu.

**Hiệu ứng ánh nắng ("có ánh nắng đẹp đẹp"):**
- Nền trang là gradient bầu trời thay đổi theo chủ đề + **vầng sáng mặt trời (radial glow)** di chuyển dọc **cung trời** theo giờ hiện tại (vị trí thấp ở bình minh/hoàng hôn, cao ở giữa trưa), có tia nắng mờ (light rays / god rays) và hạt bụi sáng nhẹ ở Giờ vàng.
- Thẻ/card dùng hiệu ứng kính mờ nhẹ (glassmorphism) với **viền bắt sáng** và **bóng đổ mềm đổi theo hướng nắng**; thanh tiến trình, badge trạng thái và biểu đồ ăn màu theo palette chủ đề.
- Chuyển đổi màu **mượt (transition 1–2s)** giữa các khung giờ; áp dụng chủ đề ngay khi tải trang để không bị nháy trắng/đen.
- Tôn trọng `prefers-reduced-motion`: tắt tia nắng/chuyển động khi người dùng yêu cầu giảm hiệu ứng.

**Widget `Remaining daylight` (Thời gian còn lại của ánh sáng):**
- Hiển thị trên thanh đầu/trang Dashboard: biểu tượng mặt trời trên **vòng cung ngày** + dòng chữ tự cập nhật, ví dụ:
  - Ban ngày: *"Còn 2 giờ 14 phút nắng đến hoàng hôn"* kèm thanh tiến trình phần ngày đã trôi qua.
  - Sau hoàng hôn: *"Nắng đã tắt · Còn 10 giờ 32 phút đến bình minh"*.
- Tính từ giờ bình minh / hoàng hôn theo ngày & vĩ độ (có thể dùng thư viện nhẹ `suncalc`), cập nhật mỗi phút.

**Widget `Moon phase` (Pha trăng):**
- Tính pha trăng từ ngày hiện tại (chu kỳ synodic ~29,53 ngày), hiển thị biểu tượng mặt trăng khuyết/đầy tương ứng + tên pha tiếng Việt (*Trăng mới, Trăng non, Thượng nguyệt, Trăng tròn, Hạ nguyệt...*), nổi bật vào chủ đề `moon-phase` / `blue-hour`.

**Điều khiển chủ đề:**
- Mặc định **Tự động theo giờ**; Admin có thể chọn thủ công 1 trong 6 chủ đề (hoặc quay lại Tự động) từ menu góc phải; lựa chọn lưu trong `localStorage` trên từng thiết bị.

### 5.2. Bố cục, responsive & trạng thái giao diện
- **PC (≥ 1024px)**: sidebar cố định + bảng dữ liệu đầy đủ cột.
- **Tablet (768–1023px)**: sidebar thu gọn, bảng cuộn ngang.
- **Điện thoại (< 768px)**: thanh điều hướng dạng drawer/bottom-nav, danh sách đơn hiển thị dạng **card** thay vì bảng rộng, form xếp 1 cột, nút hành động dễ chạm; widget ánh sáng & biểu đồ thu gọn gọn gàng.
- Có trạng thái tải (skeleton/loading), trạng thái rỗng (empty), thông báo lỗi, toast phản hồi, hộp thoại xác nhận xóa.
- Định dạng tiền: `1.000.000 ₫`, căn phải ở cột số; ngày hiển thị `dd/mm/yyyy`; badge màu theo trạng thái (xám = chưa cọc/chưa order, vàng = đã cọc/đã order, xanh dương = đang vận chuyển, xanh lá = full/đã xong).
- Bảo vệ dữ liệu nhập liệu: xác nhận trước khi rời form có thay đổi.

---

## 6. Yêu cầu kỹ thuật & PWA

### 6.1. Kiến trúc đề xuất
- **Frontend**: React + TypeScript + Vite, React Router, TanStack Query, Tailwind CSS (token màu theo 6 chủ đề ánh sáng), `recharts` (biểu đồ tuần/tháng/năm), `suncalc` (bình minh/hoàng hôn/pha trăng), lucide-react (icon).
- **Backend**: Node.js + TypeScript (Express/Fastify), `pg` + migration có phiên bản (hoặc Prisma/Drizzle), validation đầu vào (Zod), xác thực phiên, logging.
- **Database**: PostgreSQL (connection pool, backup định kỳ bằng `pg_dump`, khôi phục được).
- **Triển khai**: Docker Compose (`web` + `db` + volume dữ liệu), cấu hình qua `.env` (`DATABASE_URL`, `ADMIN_USERNAME`, `ADMIN_PASSWORD_HASH`, `SESSION_SECRET`, `APP_LATITUDE`, `APP_LONGITUDE`, `APP_TIMEZONE`), HTTPS qua reverse proxy (Caddy/Nginx) hoặc nền tảng có TLS sẵn.

### 6.2. PWA (cài đặt trên Android, iOS, tablet, PC)
- `manifest.webmanifest`: tên ứng dụng, icon 192×192 & 512×512 (maskable, họa tiết mặt trời/ánh nắng), `display: standalone`, `start_url`, `theme_color`/`background_color` cập nhật theo chủ đề, hướng dẫn "Thêm vào màn hình chính" cho iOS Safari.
- Service Worker: cache **app shell** (HTML/CSS/JS/icon) để mở nhanh; dữ liệu đơn/khách **luôn lấy từ PostgreSQL**, không hỗ trợ thêm/sửa khi offline ⇒ khi mất mạng hiển thị banner "Đang offline — cần kết nối để đồng bộ dữ liệu" và chặn thao tác ghi thay vì lưu cục bộ tránh lệch dữ liệu.
- **HTTPS là điều kiện bắt buộc** để trình duyệt cho phép cài PWA (đặc biệt iOS).

### 6.3. Bảo mật & vận hành
- Mật khẩu Admin băm Argon2/bcrypt; không lưu mật khẩu plaintext; cookie phiên `httpOnly`, `Secure`, `SameSite=Strict`; CSRF protection; rate limit cho `/login`; tiêu đề bảo mật (CSP, HSTS, X-Content-Type-Options).
- Mọi truy vấn dùng parameterized query; phân quyền tập trung ở middleware xác thực Admin.
- Ghi `activity_logs` cho thao tác thêm/sửa/xóa khách, CTV, đơn và đăng nhập.
- Sao lưu PostgreSQL định kỳ (vd: mỗi ngày, giữ 30 bản); có script khôi phục.
- Kiểm thử tối thiểu: unit test công thức Thành tiền / Doanh thu (mọi tổ hợp trạng thái, hoa hồng 0%, 10%, ưu đãi = 0, ưu đãi = tổng tiền hàng), test API nhóm doanh thu theo tuần T2–CN / tháng / năm (kể cả ranh giới năm, tuần qua năm), test xác thực, test chuyển chủ đề & remaining daylight.

---

## 7. Giả định & Quyết định thiết kế (đã chốt / cần lưu ý khi triển khai)

| # | Giả định / Quyết định | Lý do / Nguồn |
|---|---|---|
| 1 | "đơn giản của mỗi sản phẩm" được hiểu là **đơn giá của mỗi sản phẩm** | Theo ngữ cảnh công thức Thành tiền |
| 2 | Ưu đãi tách thành **số tiền ưu đãi** + **ghi chú ưu đãi (string)** | Xác nhận của người yêu cầu |
| 3 | **Không lưu số tiền cọc/thực thu**; trạng thái thanh toán chỉ là nhãn | Xác nhận của người yêu cầu |
| 4 | **Không có bảng sản phẩm**; nhập tự do tên SP, số lượng, đơn giá trên từng dòng đơn | Xác nhận của người yêu cầu |
| 5 | "Người ghi" **liên kết trực tiếp tới bảng CTV** và là đơn vị nhận hoa hồng; Boss = 0% | Xác nhận của người yêu cầu |
| 6 | CTV **không có tài khoản đăng nhập**; chỉ Admin đăng nhập và thao tác toàn bộ | Yêu cầu "đăng nhập chỉ admin" |
| 7 | Mã khách / mã đơn tự sinh, cho sửa, duy nhất | Bổ sung để tránh trùng lặp |
| 8 | Lưu **snapshot hoa hồng tại thời điểm lập đơn** | Tránh đổi lịch sử doanh thu khi sửa bảng CTV |
| 9 | Làm tròn tiền về **đồng**; ưu đãi không vượt quá tổng tiền hàng | Chuẩn tiền VND |
| 10 | Dùng **xóa mềm** cho khách/CTV/đơn | Giữ nguyên lịch sử & báo cáo doanh thu |
| 11 | Doanh thu = Thành tiền sau trừ hoa hồng CTV, **không trừ chi phí vốn/ship** | Không có trường dữ liệu chi phí trong yêu cầu |
| 12 | PWA cần **HTTPS**; không đồng bộ ghi khi offline | Giải pháp React + PostgreSQL |
| 13 | Giao diện **6 chủ đề theo chu kỳ mặt trời + pha trăng**, tự đổi theo giờ, cho phép chọn tay; mặc định theo vị trí TP.HCM (`Asia/Ho_Chi_Minh`) | Yêu cầu bổ sung về front-end style |
| 14 | Biểu đồ doanh thu ghi nhận theo **`order_date`** (ngày đặt hàng), tuần bắt đầu **Thứ 2**, chỉ tính đơn `PAID_FULL` + `DONE` | Đồng nhất với dữ liệu hiện có, không thêm trường ngày chốt |

> Nếu sau này cần doanh thu tính theo **ngày hoàn tất thanh toán/giao hàng** thay vì ngày đặt, hoặc cần lưu số tiền cọc thực tế, nhiều admin/phân quyền, bảng danh mục sản phẩm/tồn kho, trừ thêm phí ship/vốn → xem mục 8.

---

## 8. Phạm vi mở rộng (Backlog — không bắt buộc ở phiên bản 1.0)

- Quản lý danh mục sản phẩm & bảng giá, tồn kho.
- Lưu chi tiết từng lần thu tiền/cọc, công nợ còn lại, ngày thanh toán, ngày giao hàng; tùy chọn ghi nhận doanh thu theo ngày hoàn tất thay vì ngày đặt hàng.
- Nhiều tài khoản admin / phân quyền (Boss, kế toán, CTV đăng nhập xem đơn của mình).
- Nhập/xuất hàng loạt (CSV/Excel), xuất hóa đơn/PDF, gửi thông báo.
- Báo cáo chi phí (vốn hàng, phí ship) ⇒ lợi nhuận ròng; so sánh doanh thu kỳ này với kỳ trước.

---

## 9. Tiêu chí chấp nhận (Acceptance Criteria)

- [ ] Chỉ tài khoản Admin đăng nhập được; mọi trang/API khác từ chối khi chưa đăng nhập; đăng xuất & đổi mật khẩu hoạt động.
- [ ] CRUD Khách hàng đầy đủ: mã, tên, địa chỉ, sđt, note; tìm kiếm & không trùng mã.
- [ ] CRUD Cộng tác viên đầy đủ: mã, tên, hoa hồng (%); Boss có hoa hồng 0% và không bị xóa/đổi.
- [ ] Tạo/sửa được đơn có **nhiều dòng sản phẩm** (tên tự do, số lượng, đơn giá), gắn mã + tên khách, ngày đặt, người ghi, ưu đãi (số + ghi chú), note, 2 nhóm trạng thái.
- [ ] Thành tiền tự tính đúng `Σ(SL × Đơn giá) − Ưu đãi`, không nhập tay.
- [ ] Cột **Doanh thu chỉ hiển thị số** khi `Thanh toán full` **và** `Đã xong`; mọi tổ hợp trạng thái khác hiển thị `—` và không tính vào tổng doanh thu hay biểu đồ.
- [ ] Doanh thu tính đúng `Thành tiền × (1 − hoa hồng CTV/100)`; với Boss (`0%`) thì `Doanh thu = Thành tiền`; thay đổi hoa hồng CTV không làm đổi đơn cũ.
- [ ] **Biểu đồ doanh thu** có 3 chế độ: **Theo tuần (T2 → CN)**, **Theo tháng (1–12)**, **Theo năm**; chỉ lấy đơn đủ điều kiện, điều hướng kỳ & lọc CTV đúng, **có nhãn số tiền trên mỗi cột**, tooltip & xuất CSV hoạt động, hiển thị tốt trên mobile.
- [ ] Mã `KH-xxxx` / `CTV-xxxx` / `DH-YYYYMMDD-xxxx` tự điền, không tái sử dụng sau khi xóa; đơn xóa nằm ở tab «Đơn hàng bị xóa» và khôi phục được; đơn chốt sau 1 ngày tự sang tab «Đã hoàn thành»; bộ lọc gộp «Chưa thanh toán full» / «Chưa xong» hoạt động; «Chỉ đơn có doanh thu» hiện tất cả; KPI «Cần giao hàng»/«Cần thu tiền», đơn gần đây và tên khách trong danh sách đơn click xem chi tiết được.
- [ ] **Chủ đề ánh sáng** đủ 6 trạng thái `sunrise`, `solar-noon`, `golden-hour`, `sunset`, `blue-hour`, `moon-phase` với hiệu ứng nắng đẹp, tự đổi theo giờ, chọn tay được, chuyển mượt, chữ/số vẫn rõ ràng; widget **remaining daylight** và **pha trăng** hiển thị đúng.
- [ ] Lọc/tìm kiếm/sắp xếp/xuất CSV danh sách đơn hoạt động theo đúng bộ lọc.
- [ ] Giao diện hiển thị tốt trên PC, tablet, điện thoại Android/iOS.
- [ ] Ứng dụng cài đặt được dưới dạng PWA (manifest + icon + service worker) qua HTTPS.
- [ ] Dữ liệu lưu trong PostgreSQL, có migration & backup; thao tác nhạy cảm được ghi nhật ký.
