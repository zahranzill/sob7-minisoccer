-- 0006_settings_holidays_and_venue_meta.sql
-- Penambahan konfigurasi DP/aturan pemesanan, metadata venue, metadata pricing_rules, dan tabel holidays

ALTER TABLE venue_settings
  ADD COLUMN IF NOT EXISTS dp_mode TEXT NOT NULL DEFAULT 'PERCENT',
  ADD COLUMN IF NOT EXISTS dp_min_amount INTEGER NOT NULL DEFAULT 100000,
  ADD COLUMN IF NOT EXISTS min_booking_hours INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS max_booking_hours INTEGER NOT NULL DEFAULT 6,
  ADD COLUMN IF NOT EXISTS max_advance_days INTEGER NOT NULL DEFAULT 30,
  ADD COLUMN IF NOT EXISTS description TEXT NULL,
  ADD COLUMN IF NOT EXISTS photos JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS facilities JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS map_url TEXT NULL;

DO $$ BEGIN
  ALTER TABLE venue_settings
    ADD CONSTRAINT venue_settings_dp_mode_chk CHECK (dp_mode IN ('PERCENT', 'FIXED'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE venue_settings
    ADD CONSTRAINT venue_settings_dp_min_amount_chk CHECK (dp_min_amount > 0);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE venue_settings
    ADD CONSTRAINT venue_settings_booking_hours_chk CHECK (
      min_booking_hours >= 1 AND max_booking_hours >= min_booking_hours
    );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE venue_settings
    ADD CONSTRAINT venue_settings_max_advance_days_chk CHECK (max_advance_days >= 1);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE pricing_rules
  ADD COLUMN IF NOT EXISTS label TEXT NULL,
  ADD COLUMN IF NOT EXISTS is_peak BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS holidays (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  holiday_date DATE NOT NULL UNIQUE,
  name TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_holidays_updated_at ON holidays;
CREATE TRIGGER trg_holidays_updated_at
  BEFORE UPDATE ON holidays
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

GRANT ALL PRIVILEGES ON TABLE holidays TO app_migrator;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE holidays TO app_rw;
GRANT SELECT ON TABLE holidays TO readonly_report;
