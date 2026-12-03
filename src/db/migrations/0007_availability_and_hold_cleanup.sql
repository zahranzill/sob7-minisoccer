-- 0007_availability_and_hold_cleanup.sql
-- Fungsi publik ketersediaan slot tanpa kebocoran PII, pelepasan hold kedaluwarsa, dan kontak WhatsApp venue

ALTER TABLE venue_settings
  ADD COLUMN IF NOT EXISTS whatsapp_number TEXT NOT NULL DEFAULT '6281100000002';

ALTER TABLE bookings
  ADD COLUMN IF NOT EXISTS planned_pay_amount INTEGER NULL;

DO $$ BEGIN
  ALTER TABLE bookings
    ADD CONSTRAINT bookings_planned_pay_amount_chk CHECK (
      planned_pay_amount IS NULL OR planned_pay_amount >= 0
    );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Fungsi aman untuk membaca slot terisi/ditahan pada halaman publik (/ dan /jadwal)
-- tanpa membuka PII pelanggan di balik RLS.
CREATE OR REPLACE FUNCTION get_public_slot_occupancies(
  p_field_id SMALLINT,
  p_from TIMESTAMPTZ,
  p_to TIMESTAMPTZ
)
RETURNS TABLE (
  time_range TSTZRANGE,
  occupancy_status TEXT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    b.time_range,
    CASE
      WHEN b.status = 'PENDING_PAYMENT' THEN 'HOLD'
      ELSE 'BOOKED'
    END AS occupancy_status
  FROM bookings b
  WHERE b.field_id = p_field_id
    AND b.time_range && tstzrange(p_from, p_to, '[)')
    AND (
      b.status IN ('CONFIRMED', 'CHECKED_IN', 'COMPLETED', 'NO_SHOW')
      OR (
        b.status = 'PENDING_PAYMENT'
        AND (b.expires_at IS NULL OR b.expires_at > now())
      )
    );
$$;

-- Fungsi untuk melepaskan hold PENDING_PAYMENT yang sudah melewati expires_at.
-- Dipanggil di awal transaksi createBooking dan oleh job pg-boss tiap 1 menit.
CREATE OR REPLACE FUNCTION expire_stale_booking_holds(
  p_field_id SMALLINT DEFAULT 1,
  p_range TSTZRANGE DEFAULT NULL
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_count INTEGER := 0;
BEGIN
  WITH expired AS (
    UPDATE bookings
    SET status = 'EXPIRED',
        version = version + 1,
        updated_at = now()
    WHERE field_id = p_field_id
      AND status = 'PENDING_PAYMENT'
      AND expires_at IS NOT NULL
      AND expires_at <= now()
      AND (p_range IS NULL OR time_range && p_range)
    RETURNING id
  ),
  hist AS (
    INSERT INTO booking_status_history (booking_id, from_status, to_status, reason, changed_by)
    SELECT id, 'PENDING_PAYMENT', 'EXPIRED', 'HOLD_EXPIRED', NULL
    FROM expired
  )
  SELECT count(*)::int INTO v_count FROM expired;

  RETURN v_count;
END;
$$;

GRANT EXECUTE ON FUNCTION get_public_slot_occupancies(SMALLINT, TIMESTAMPTZ, TIMESTAMPTZ)
  TO app_rw, readonly_report, app_migrator;

GRANT EXECUTE ON FUNCTION expire_stale_booking_holds(SMALLINT, TSTZRANGE)
  TO app_rw, app_migrator;
