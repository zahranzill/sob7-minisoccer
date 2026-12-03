-- 0002_core_tables_and_constraints.sql
-- Skema tabel inti, constraint integritas slot & overlap, serta index wajib

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  phone TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  name TEXT NOT NULL,
  address TEXT NULL,
  role user_role NOT NULL DEFAULT 'customer',
  must_change_password BOOLEAN NOT NULL DEFAULT false,
  status user_status NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ NULL,
  CONSTRAINT users_phone_e164_chk CHECK (phone ~ '^\+[1-9][0-9]{7,14}$')
);

CREATE TABLE IF NOT EXISTS venue_settings (
  id SMALLINT PRIMARY KEY DEFAULT 1,
  name TEXT NOT NULL,
  address TEXT NOT NULL,
  lat NUMERIC(9, 6) NULL,
  lng NUMERIC(9, 6) NULL,
  timezone TEXT NOT NULL DEFAULT 'Asia/Jakarta',
  dp_min_percent INTEGER NOT NULL,
  settlement_deadline_hours INTEGER NOT NULL,
  hold_minutes INTEGER NOT NULL,
  policy_version TEXT NOT NULL DEFAULT 'v1',
  is_active BOOLEAN NOT NULL DEFAULT true,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT venue_settings_singleton_chk CHECK (id = 1),
  CONSTRAINT venue_settings_timezone_chk CHECK (timezone = 'Asia/Jakarta'),
  CONSTRAINT venue_settings_dp_min_percent_chk CHECK (dp_min_percent BETWEEN 1 AND 100),
  CONSTRAINT venue_settings_settlement_deadline_chk CHECK (settlement_deadline_hours >= 0),
  CONSTRAINT venue_settings_hold_minutes_chk CHECK (hold_minutes > 0)
);

CREATE TABLE IF NOT EXISTS fields (
  id SMALLINT PRIMARY KEY DEFAULT 1,
  name TEXT NOT NULL,
  description TEXT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT fields_singleton_chk CHECK (id = 1)
);

CREATE TABLE IF NOT EXISTS operating_hours (
  day_of_week SMALLINT PRIMARY KEY,
  open_time TIME NOT NULL,
  close_time TIME NOT NULL,
  is_open BOOLEAN NOT NULL DEFAULT true,
  CONSTRAINT operating_hours_dow_chk CHECK (day_of_week BETWEEN 0 AND 6),
  CONSTRAINT operating_hours_range_chk CHECK (close_time > open_time),
  CONSTRAINT operating_hours_open_hour_chk CHECK (
    EXTRACT(MINUTE FROM open_time) = 0 AND EXTRACT(SECOND FROM open_time) = 0
  ),
  CONSTRAINT operating_hours_close_hour_chk CHECK (
    EXTRACT(MINUTE FROM close_time) = 0 AND EXTRACT(SECOND FROM close_time) = 0
  )
);

CREATE TABLE IF NOT EXISTS blackouts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  field_id SMALLINT NOT NULL DEFAULT 1 REFERENCES fields(id) ON DELETE RESTRICT,
  start_at TIMESTAMPTZ NOT NULL,
  end_at TIMESTAMPTZ NOT NULL,
  reason TEXT NOT NULL,
  created_by UUID NULL REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT blackouts_range_chk CHECK (end_at > start_at)
);

CREATE TABLE IF NOT EXISTS pricing_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  field_id SMALLINT NOT NULL DEFAULT 1 REFERENCES fields(id) ON DELETE RESTRICT,
  day_type day_type_enum NOT NULL,
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  price_per_hour INTEGER NOT NULL,
  valid_from DATE NOT NULL,
  valid_to DATE NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT pricing_rules_time_range_chk CHECK (end_time > start_time),
  CONSTRAINT pricing_rules_price_chk CHECK (price_per_hour > 0),
  CONSTRAINT pricing_rules_valid_dates_chk CHECK (valid_to IS NULL OR valid_to >= valid_from)
);

CREATE TABLE IF NOT EXISTS bookings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  field_id SMALLINT NOT NULL DEFAULT 1 REFERENCES fields(id) ON DELETE RESTRICT,
  user_id UUID NULL REFERENCES users(id) ON DELETE SET NULL,
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  time_range TSTZRANGE NOT NULL,
  status booking_status NOT NULL DEFAULT 'PENDING_PAYMENT',
  total_amount INTEGER NOT NULL,
  paid_amount INTEGER NOT NULL DEFAULT 0,
  payment_status payment_status_enum NOT NULL DEFAULT 'UNPAID',
  expires_at TIMESTAMPTZ NULL,
  source booking_source_enum NOT NULL DEFAULT 'online',
  created_by UUID NULL REFERENCES users(id) ON DELETE SET NULL,
  policy_version TEXT NOT NULL DEFAULT 'v1',
  policy_accepted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  version INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT bookings_code_format_chk CHECK (code ~ '^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6,8}$'),
  CONSTRAINT bookings_customer_phone_e164_chk CHECK (customer_phone ~ '^\+[1-9][0-9]{7,14}$'),
  CONSTRAINT bookings_amounts_chk CHECK (total_amount >= 0 AND paid_amount >= 0),
  CONSTRAINT bookings_version_chk CHECK (version >= 1),
  CONSTRAINT booking_hourly_slot CHECK (
    NOT isempty(time_range)
    AND lower_inc(time_range)
    AND NOT upper_inc(time_range)
    AND upper(time_range) > lower(time_range)
    AND date_trunc('hour', lower(time_range) AT TIME ZONE 'Asia/Jakarta')
        = (lower(time_range) AT TIME ZONE 'Asia/Jakarta')
    AND date_trunc('hour', upper(time_range) AT TIME ZONE 'Asia/Jakarta')
        = (upper(time_range) AT TIME ZONE 'Asia/Jakarta')
  ),
  CONSTRAINT no_overlapping_bookings EXCLUDE USING gist (
    field_id WITH =,
    time_range WITH &&
  ) WHERE (status NOT IN ('EXPIRED', 'CANCELLED'))
);

CREATE INDEX IF NOT EXISTS idx_bookings_user_created
  ON bookings (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_bookings_status_expires
  ON bookings (status, expires_at);

CREATE TABLE IF NOT EXISTS booking_status_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  from_status booking_status NULL,
  to_status booking_status NOT NULL,
  reason TEXT NULL,
  changed_by UUID NULL REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  type payment_type_enum NOT NULL,
  method payment_method_enum NOT NULL,
  provider TEXT NULL,
  provider_ref TEXT NULL,
  amount INTEGER NOT NULL,
  status payment_record_status_enum NOT NULL DEFAULT 'PENDING',
  paid_at TIMESTAMPTZ NULL,
  received_by UUID NULL REFERENCES users(id) ON DELETE SET NULL,
  raw_payload JSONB NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT payments_amount_chk CHECK (amount > 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_provider_ref
  ON payments (provider_ref)
  WHERE provider_ref IS NOT NULL;

CREATE TABLE IF NOT EXISTS webhook_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider TEXT NOT NULL,
  event_id TEXT NOT NULL UNIQUE,
  payload JSONB NOT NULL,
  processed_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID NULL REFERENCES users(id) ON DELETE SET NULL,
  actor_role TEXT NULL,
  action TEXT NOT NULL,
  entity TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  before_data JSONB NULL,
  after_data JSONB NULL,
  ip_address TEXT NULL,
  user_agent TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_entity
  ON audit_logs (entity, entity_id, created_at);

CREATE TABLE IF NOT EXISTS promo_codes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  description TEXT NULL,
  discount_type TEXT NOT NULL,
  discount_value INTEGER NOT NULL,
  max_discount_amount INTEGER NULL,
  valid_from TIMESTAMPTZ NULL,
  valid_to TIMESTAMPTZ NULL,
  usage_limit INTEGER NULL,
  used_count INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT promo_codes_discount_type_chk CHECK (discount_type IN ('PERCENT', 'FIXED')),
  CONSTRAINT promo_codes_discount_value_chk CHECK (discount_value > 0),
  CONSTRAINT promo_codes_max_discount_chk CHECK (
    max_discount_amount IS NULL OR max_discount_amount > 0
  ),
  CONSTRAINT promo_codes_usage_limit_chk CHECK (usage_limit IS NULL OR usage_limit > 0),
  CONSTRAINT promo_codes_used_count_chk CHECK (used_count >= 0)
);
