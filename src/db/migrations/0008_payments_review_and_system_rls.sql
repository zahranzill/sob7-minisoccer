-- 0008_payments_review_and_system_rls.sql
-- Kolom review admin untuk pembayaran anomali/terlambat dan kebijakan RLS untuk konteks system

ALTER TABLE bookings
  ADD COLUMN IF NOT EXISTS needs_admin_review BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS review_note TEXT NULL;

ALTER TABLE payments
  ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS payment_url TEXT NULL;

DROP POLICY IF EXISTS bookings_system_all ON bookings;
CREATE POLICY bookings_system_all ON bookings
  FOR ALL
  TO app_rw
  USING (current_app_user_role() = 'system')
  WITH CHECK (current_app_user_role() = 'system');

DROP POLICY IF EXISTS payments_system_all ON payments;
CREATE POLICY payments_system_all ON payments
  FOR ALL
  TO app_rw
  USING (current_app_user_role() = 'system')
  WITH CHECK (current_app_user_role() = 'system');

DROP POLICY IF EXISTS booking_status_history_system_all ON booking_status_history;
CREATE POLICY booking_status_history_system_all ON booking_status_history
  FOR ALL
  TO app_rw
  USING (current_app_user_role() = 'system')
  WITH CHECK (current_app_user_role() = 'system');
