-- 0016_three_tier_hourly_pricing.sql
-- Penetapan tarif per jam terbaru (berlaku sama di Weekday, Weekend & Tanggal Merah):
-- - 07:00 - 14:00 (Pagi)          : Rp350.000 / jam
-- - 14:00 - 17:00 (Sore)          : Rp450.000 / jam
-- - 17:00 - 23:00 (Malam / Tutup) : Rp525.000 / jam (berlaku juga untuk perpanjangan 22:00-24:00)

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
      (1, 'WEEKDAY', 'Pagi', false, '07:00:00', '14:00:00', 350000, '2026-01-01', NULL, true),
      (1, 'WEEKDAY', 'Sore', false, '14:00:00', '17:00:00', 450000, '2026-01-01', NULL, true),
      (1, 'WEEKDAY', 'Malam', true, '17:00:00', '23:00:00', 525000, '2026-01-01', NULL, true),
      (1, 'WEEKEND', 'Pagi', false, '07:00:00', '14:00:00', 350000, '2026-01-01', NULL, true),
      (1, 'WEEKEND', 'Sore', false, '14:00:00', '17:00:00', 450000, '2026-01-01', NULL, true),
      (1, 'WEEKEND', 'Malam', true, '17:00:00', '23:00:00', 525000, '2026-01-01', NULL, true),
      (1, 'HOLIDAY', 'Pagi', false, '07:00:00', '14:00:00', 350000, '2026-01-01', NULL, true),
      (1, 'HOLIDAY', 'Sore', false, '14:00:00', '17:00:00', 450000, '2026-01-01', NULL, true),
      (1, 'HOLIDAY', 'Malam', true, '17:00:00', '23:00:00', 525000, '2026-01-01', NULL, true);
  END IF;
END
$$;
