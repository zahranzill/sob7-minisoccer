-- 0020_per_hour_tiered_dp.sql
-- Pembaruan ketentuan DP per jam (otomatis dikalikan untuk booking >= 2 jam):
-- - Jam 07:00 - 17:00 WIB        : Rp100.000 / jam
-- - Jam 17:00 - 22:00+ WIB       : Rp150.000 / jam (Weekday & Weekend sama)

ALTER TABLE venue_settings
  ALTER COLUMN dp_mode SET DEFAULT 'FIXED',
  ALTER COLUMN dp_min_amount SET DEFAULT 100000,
  ALTER COLUMN dp_night_min_amount SET DEFAULT 150000;

UPDATE venue_settings
SET dp_mode = 'FIXED',
    dp_min_amount = 100000,
    dp_night_min_amount = 150000
WHERE id = 1;
