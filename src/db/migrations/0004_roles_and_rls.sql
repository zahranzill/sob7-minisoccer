-- 0004_roles_and_rls.sql
-- Role least-privilege (app_migrator, app_rw, readonly_report), fungsi konteks SET LOCAL, dan RLS

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_migrator') THEN
    CREATE ROLE app_migrator LOGIN PASSWORD 'sob7_migrator_dev_password'
      NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_rw') THEN
    CREATE ROLE app_rw LOGIN PASSWORD 'sob7_app_rw_dev_password'
      NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'readonly_report') THEN
    CREATE ROLE readonly_report LOGIN PASSWORD 'sob7_readonly_dev_password'
      NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
END
$$;

DO $$
BEGIN
  EXECUTE format(
    'GRANT CONNECT ON DATABASE %I TO app_migrator, app_rw, readonly_report',
    current_database()
  );
END
$$;

REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC;

GRANT USAGE, CREATE ON SCHEMA public TO app_migrator;
GRANT USAGE ON SCHEMA public TO app_rw, readonly_report;

-- app_migrator: kontrol penuh atas objek tabel aplikasi untuk migrasi berikutnya
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO app_migrator;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO app_migrator;

-- app_rw: CRUD pada tabel operasional, hanya SELECT & INSERT pada audit_logs
GRANT SELECT, INSERT, UPDATE, DELETE ON
  users,
  venue_settings,
  fields,
  operating_hours,
  blackouts,
  pricing_rules,
  bookings,
  booking_status_history,
  payments,
  webhook_events,
  promo_codes
TO app_rw;

GRANT SELECT, INSERT ON audit_logs TO app_rw;
REVOKE UPDATE, DELETE, TRUNCATE ON audit_logs FROM PUBLIC, app_rw, readonly_report, app_migrator;

-- readonly_report: SELECT read-only (tanpa kolom password_hash pada users)
GRANT SELECT ON
  venue_settings,
  fields,
  operating_hours,
  blackouts,
  pricing_rules,
  bookings,
  booking_status_history,
  payments,
  webhook_events,
  audit_logs,
  promo_codes
TO readonly_report;

GRANT SELECT (
  id,
  phone,
  name,
  address,
  role,
  must_change_password,
  status,
  created_at,
  updated_at,
  deleted_at
) ON users TO readonly_report;

-- Helper konteks sesi (diisi via SET LOCAL / set_config(..., true) per transaksi)
CREATE OR REPLACE FUNCTION current_app_user_id()
RETURNS UUID
LANGUAGE sql
STABLE
AS $$
  SELECT NULLIF(current_setting('app.current_user_id', true), '')::uuid;
$$;

CREATE OR REPLACE FUNCTION current_app_user_role()
RETURNS TEXT
LANGUAGE sql
STABLE
AS $$
  SELECT NULLIF(current_setting('app.current_user_role', true), '');
$$;

GRANT EXECUTE ON FUNCTION current_app_user_id() TO app_rw, readonly_report, app_migrator;
GRANT EXECUTE ON FUNCTION current_app_user_role() TO app_rw, readonly_report, app_migrator;

-- Aktifkan dan paksa Row Level Security
ALTER TABLE bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookings FORCE ROW LEVEL SECURITY;

ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments FORCE ROW LEVEL SECURITY;

ALTER TABLE booking_status_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE booking_status_history FORCE ROW LEVEL SECURITY;

-- Kebijakan RLS: bookings
DROP POLICY IF EXISTS bookings_admin_owner_all ON bookings;
CREATE POLICY bookings_admin_owner_all ON bookings
  FOR ALL
  TO app_rw
  USING (current_app_user_role() IN ('admin', 'owner'))
  WITH CHECK (current_app_user_role() IN ('admin', 'owner'));

DROP POLICY IF EXISTS bookings_customer_select ON bookings;
CREATE POLICY bookings_customer_select ON bookings
  FOR SELECT
  TO app_rw
  USING (
    current_app_user_role() = 'customer'
    AND user_id IS NOT NULL
    AND user_id = current_app_user_id()
  );

DROP POLICY IF EXISTS bookings_customer_insert ON bookings;
CREATE POLICY bookings_customer_insert ON bookings
  FOR INSERT
  TO app_rw
  WITH CHECK (
    current_app_user_role() = 'customer'
    AND user_id IS NOT NULL
    AND user_id = current_app_user_id()
  );

DROP POLICY IF EXISTS bookings_customer_update ON bookings;
CREATE POLICY bookings_customer_update ON bookings
  FOR UPDATE
  TO app_rw
  USING (
    current_app_user_role() = 'customer'
    AND user_id IS NOT NULL
    AND user_id = current_app_user_id()
  )
  WITH CHECK (
    current_app_user_role() = 'customer'
    AND user_id IS NOT NULL
    AND user_id = current_app_user_id()
  );

DROP POLICY IF EXISTS bookings_readonly_report_select ON bookings;
CREATE POLICY bookings_readonly_report_select ON bookings
  FOR SELECT
  TO readonly_report
  USING (true);

-- Kebijakan RLS: payments
DROP POLICY IF EXISTS payments_admin_owner_all ON payments;
CREATE POLICY payments_admin_owner_all ON payments
  FOR ALL
  TO app_rw
  USING (current_app_user_role() IN ('admin', 'owner'))
  WITH CHECK (current_app_user_role() IN ('admin', 'owner'));

DROP POLICY IF EXISTS payments_customer_select ON payments;
CREATE POLICY payments_customer_select ON payments
  FOR SELECT
  TO app_rw
  USING (
    current_app_user_role() = 'customer'
    AND EXISTS (
      SELECT 1 FROM bookings b
      WHERE b.id = payments.booking_id
        AND b.user_id = current_app_user_id()
    )
  );

DROP POLICY IF EXISTS payments_customer_insert ON payments;
CREATE POLICY payments_customer_insert ON payments
  FOR INSERT
  TO app_rw
  WITH CHECK (
    current_app_user_role() = 'customer'
    AND EXISTS (
      SELECT 1 FROM bookings b
      WHERE b.id = payments.booking_id
        AND b.user_id = current_app_user_id()
    )
  );

DROP POLICY IF EXISTS payments_readonly_report_select ON payments;
CREATE POLICY payments_readonly_report_select ON payments
  FOR SELECT
  TO readonly_report
  USING (true);

-- Kebijakan RLS: booking_status_history
DROP POLICY IF EXISTS booking_status_history_admin_owner_all ON booking_status_history;
CREATE POLICY booking_status_history_admin_owner_all ON booking_status_history
  FOR ALL
  TO app_rw
  USING (current_app_user_role() IN ('admin', 'owner'))
  WITH CHECK (current_app_user_role() IN ('admin', 'owner'));

DROP POLICY IF EXISTS booking_status_history_customer_select ON booking_status_history;
CREATE POLICY booking_status_history_customer_select ON booking_status_history
  FOR SELECT
  TO app_rw
  USING (
    current_app_user_role() = 'customer'
    AND EXISTS (
      SELECT 1 FROM bookings b
      WHERE b.id = booking_status_history.booking_id
        AND b.user_id = current_app_user_id()
    )
  );

DROP POLICY IF EXISTS booking_status_history_customer_insert ON booking_status_history;
CREATE POLICY booking_status_history_customer_insert ON booking_status_history
  FOR INSERT
  TO app_rw
  WITH CHECK (
    current_app_user_role() = 'customer'
    AND EXISTS (
      SELECT 1 FROM bookings b
      WHERE b.id = booking_status_history.booking_id
        AND b.user_id = current_app_user_id()
    )
  );

DROP POLICY IF EXISTS booking_status_history_readonly_report_select ON booking_status_history;
CREATE POLICY booking_status_history_readonly_report_select ON booking_status_history
  FOR SELECT
  TO readonly_report
  USING (true);
