-- 0019_weekday_weekend_pricing_and_fixed_dp.sql
-- Pembaruan tarif Weekday vs Weekend, aturan DP tetap berbasis jam main, dan batas durasi 3 jam:
-- 1. Harga Weekday:
--    - 07:00 - 14:00 (Pagi)          : Rp325.000 / jam
--    - 14:00 - 17:00 (Sore)          : Rp425.000 / jam
--    - 17:00 - 23:00 (Malam / Tutup) : Rp525.000 / jam
-- 2. Harga Weekend (dan Hari Libur Nasional):
--    - 07:00 - 14:00 (Pagi)          : Rp350.000 / jam
--    - 14:00 - 17:00 (Sore)          : Rp450.000 / jam
--    - 17:00 - 23:00 (Malam / Tutup) : Rp550.000 / jam
-- 3. Tidak ada minimal DP persenan:
--    - Jam 07:00 - 17:00 : Rp150.000
--    - Jam 17:00 - 23:00 : Rp250.000 (berlaku sama di Weekday & Weekend)
-- 4. Maksimal durasi booking: 3 jam

ALTER TABLE venue_settings
  ADD COLUMN IF NOT EXISTS dp_night_min_amount INTEGER NOT NULL DEFAULT 250000;

DO $$ BEGIN
  ALTER TABLE venue_settings
    ADD CONSTRAINT venue_settings_dp_night_min_amount_chk CHECK (dp_night_min_amount > 0);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE venue_settings
  ALTER COLUMN dp_mode SET DEFAULT 'FIXED',
  ALTER COLUMN dp_min_amount SET DEFAULT 150000,
  ALTER COLUMN max_booking_hours SET DEFAULT 3;

UPDATE venue_settings
SET dp_mode = 'FIXED',
    dp_min_amount = 150000,
    dp_night_min_amount = 250000,
    min_booking_hours = 1,
    max_booking_hours = 3
WHERE id = 1;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM fields WHERE id = 1) THEN
    UPDATE pricing_rules
    SET is_active = false
    WHERE field_id = 1 AND is_active = true;

    INSERT INTO pricing_rules (
      field_id, day_type, label, is_peak, start_time, end_time, price_per_hour, valid_from, valid_to, is_active
    )
    VALUES
      (1, 'WEEKDAY', 'Pagi', false, '07:00:00', '14:00:00', 325000, '2026-01-01', NULL, true),
      (1, 'WEEKDAY', 'Sore', false, '14:00:00', '17:00:00', 425000, '2026-01-01', NULL, true),
      (1, 'WEEKDAY', 'Malam', true, '17:00:00', '23:00:00', 525000, '2026-01-01', NULL, true),
      (1, 'WEEKEND', 'Pagi', false, '07:00:00', '14:00:00', 350000, '2026-01-01', NULL, true),
      (1, 'WEEKEND', 'Sore', false, '14:00:00', '17:00:00', 450000, '2026-01-01', NULL, true),
      (1, 'WEEKEND', 'Malam', true, '17:00:00', '23:00:00', 550000, '2026-01-01', NULL, true),
      (1, 'HOLIDAY', 'Pagi', false, '07:00:00', '14:00:00', 350000, '2026-01-01', NULL, true),
      (1, 'HOLIDAY', 'Sore', false, '14:00:00', '17:00:00', 450000, '2026-01-01', NULL, true),
      (1, 'HOLIDAY', 'Malam', true, '17:00:00', '23:00:00', 550000, '2026-01-01', NULL, true);
  END IF;
END
$$;
