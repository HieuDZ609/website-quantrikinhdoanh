-- Schema PostgreSQL — Hệ thống quản trị Đơn hàng & Doanh thu

DO $$ BEGIN
  CREATE TYPE payment_status AS ENUM ('UNPAID', 'DEPOSIT_30', 'DEPOSIT_50', 'PAID_FULL');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE shipping_status AS ENUM ('NOT_ORDERED', 'ORDERED', 'SHIPPING', 'DELIVERED', 'DONE');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS collaborators (
  id               bigserial PRIMARY KEY,
  code             varchar(32) NOT NULL UNIQUE,
  name             varchar(255) NOT NULL,
  commission_rate  numeric(5,2) NOT NULL DEFAULT 0 CHECK (commission_rate >= 0 AND commission_rate <= 100),
  is_boss          boolean NOT NULL DEFAULT false,
  active           boolean NOT NULL DEFAULT true,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  deleted_at       timestamptz
);

CREATE TABLE IF NOT EXISTS customers (
  id          bigserial PRIMARY KEY,
  code        varchar(32) NOT NULL UNIQUE,
  name        varchar(255) NOT NULL,
  address     text NOT NULL DEFAULT '',
  phone       varchar(32) NOT NULL DEFAULT '',
  note        text NOT NULL DEFAULT '',
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  deleted_at  timestamptz
);

CREATE TABLE IF NOT EXISTS orders (
  id                        bigserial PRIMARY KEY,
  code                      varchar(32) NOT NULL UNIQUE,
  customer_id               bigint NOT NULL REFERENCES customers(id),
  order_date                date NOT NULL DEFAULT CURRENT_DATE,
  collaborator_id           bigint NOT NULL REFERENCES collaborators(id),
  commission_rate_snapshot  numeric(5,2) NOT NULL DEFAULT 0,
  discount_amount           numeric(14,2) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  discount_note             text NOT NULL DEFAULT '',
  subtotal_amount           numeric(14,2) NOT NULL DEFAULT 0,
  total_amount              numeric(14,2) NOT NULL DEFAULT 0,
  payment_status            payment_status NOT NULL DEFAULT 'UNPAID',
  shipping_status           shipping_status NOT NULL DEFAULT 'NOT_ORDERED',
  revenue                   numeric(14,2),
  completed_at              timestamptz,
  note                      text NOT NULL DEFAULT '',
  created_at                timestamptz NOT NULL DEFAULT now(),
  updated_at                timestamptz NOT NULL DEFAULT now(),
  deleted_at                timestamptz
);

CREATE TABLE IF NOT EXISTS order_items (
  id            bigserial PRIMARY KEY,
  order_id      bigint NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_name  varchar(255) NOT NULL,
  quantity      numeric(12,2) NOT NULL CHECK (quantity > 0),
  unit_price    numeric(14,2) NOT NULL CHECK (unit_price >= 0),
  line_total    numeric(14,2) NOT NULL DEFAULT 0
);

-- Chi tiêu / chi phí phát sinh (theo dõi riêng, KHÔNG trừ vào Doanh thu)
CREATE TABLE IF NOT EXISTS expenses (
  id           bigserial PRIMARY KEY,
  code         varchar(32) NOT NULL UNIQUE,
  expense_date date NOT NULL DEFAULT CURRENT_DATE,
  category     varchar(32) NOT NULL DEFAULT 'OTHER',
  title        varchar(255) NOT NULL,
  amount       numeric(14,2) NOT NULL CHECK (amount >= 0),
  payee        varchar(255) NOT NULL DEFAULT '',
  order_id     bigint REFERENCES orders(id),
  note         text NOT NULL DEFAULT '',
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  deleted_at   timestamptz
);

CREATE TABLE IF NOT EXISTS admin_account (
  id             integer PRIMARY KEY CHECK (id = 1),
  username       varchar(120) NOT NULL UNIQUE,
  password_hash  text NOT NULL,
  updated_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash  varchar(64) PRIMARY KEY,
  username    varchar(120) NOT NULL,
  expires_at  timestamptz NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS activity_logs (
  id           bigserial PRIMARY KEY,
  actor        varchar(120) NOT NULL,
  action       varchar(32) NOT NULL,
  entity_type  varchar(32) NOT NULL,
  entity_id    bigint,
  before_data  jsonb,
  after_data   jsonb,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_orders_date ON orders (order_date);
CREATE INDEX IF NOT EXISTS idx_orders_customer ON orders (customer_id);
CREATE INDEX IF NOT EXISTS idx_orders_collaborator ON orders (collaborator_id);
CREATE INDEX IF NOT EXISTS idx_orders_statuses ON orders (payment_status, shipping_status);
CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items (order_id);
CREATE INDEX IF NOT EXISTS idx_expenses_date ON expenses (expense_date);
CREATE INDEX IF NOT EXISTS idx_expenses_category ON expenses (category);
CREATE INDEX IF NOT EXISTS idx_activity_created ON activity_logs (created_at DESC);
