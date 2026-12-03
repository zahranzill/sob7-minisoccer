-- 0009_business_policy_update.sql
-- Pembaruan aturan operasional venue:
-- 1. Jam operasional 07:00 - 23:00 (booking terakhir mulai 22:00, durasi 2 jam s.d. 24:00 diizinkan)
-- 2. Minimal DP 30%
-- 3. Tarif Weekend & Hari Libur disamakan dengan Weekday (hanya dibedakan Pagi/Siang & Malam)
-- 4. Maksimal durasi booking 2 jam
-- 5. Maksimal waktu pending pembayaran (hold) 5 menit

ALTER TABLE venue_settings
  ALTER COLUMN max_booking_hours SET DEFAULT 2;

UPDATE venue_settings
SET dp_mode = 'PERCENT',
    dp_min_percent = 30,
    hold_minutes = 5,
    min_booking_hours = 1,
    max_booking_hours = 2
WHERE id = 1;

UPDATE operating_hours
SET open_time = '07:00:00',
    close_time = '23:00:00',
    is_open = true
WHERE day_of_week BETWEEN 0 AND 6;

DO $$
DECLARE
  v_day_price INTEGER;
  v_night_price INTEGER;
BEGIN
  SELECT price_per_hour INTO v_day_price
  FROM pricing_rules
  WHERE field_id = 1 AND day_type = 'WEEKDAY' AND is_peak = false AND is_active = true
  ORDER BY valid_from DESC
  LIMIT 1;

  SELECT price_per_hour INTO v_night_price
  FROM pricing_rules
  WHERE field_id = 1 AND day_type = 'WEEKDAY' AND is_peak = true AND is_active = true
  ORDER BY valid_from DESC
  LIMIT 1;

  v_day_price := COALESCE(v_day_price, 450000);
  v_night_price := COALESCE(v_night_price, 650000);

  UPDATE pricing_rules
  SET is_active = false
  WHERE field_id = 1 AND is_active = true;

  IF EXISTS (SELECT 1 FROM fields WHERE id = 1) THEN
    INSERT INTO pricing_rules (
      field_id, day_type, label, is_peak, start_time, end_time, price_per_hour, valid_from, valid_to, is_active
    )
    VALUES
      (1, 'WEEKDAY', 'Pagi / Siang', false, '07:00:00', '16:00:00', v_day_price, '2026-01-01', NULL, true),
      (1, 'WEEKDAY', 'Malam', true, '16:00:00', '24:00:00', v_night_price, '2026-01-01', NULL, true),
      (1, 'WEEKEND', 'Pagi / Siang', false, '07:00:00', '16:00:00', v_day_price, '2026-01-01', NULL, true),
      (1, 'WEEKEND', 'Malam', true, '16:00:00', '24:00:00', v_night_price, '2026-01-01', NULL, true),
      (1, 'HOLIDAY', 'Pagi / Siang', false, '07:00:00', '16:00:00', v_day_price, '2026-01-01', NULL, true),
      (1, 'HOLIDAY', 'Malam', true, '16:00:00', '24:00:00', v_night_price, '2026-01-01', NULL, true);
  END IF;
END $$;
