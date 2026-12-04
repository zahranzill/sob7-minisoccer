-- 0018_field_maintenance_and_referee_hours.sql
-- Pencatatan nama wasit pada booking (jam kerja wasit) dan log pemeliharaan lapangan (siklus 75-100 jam)

ALTER TABLE bookings
  ADD COLUMN IF NOT EXISTS referee_name TEXT NULL,
  ADD COLUMN IF NOT EXISTS referee_assigned_at TIMESTAMPTZ NULL;

CREATE INDEX IF NOT EXISTS idx_bookings_referee_name_lower
  ON bookings ((LOWER(BTRIM(referee_name))))
  WHERE referee_name IS NOT NULL AND BTRIM(referee_name) <> '';

CREATE TABLE IF NOT EXISTS field_maintenance_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  field_id SMALLINT NOT NULL DEFAULT 1 REFERENCES fields(id) ON DELETE CASCADE,
  performed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  hours_at_maintenance NUMERIC(8,2) NOT NULL DEFAULT 0 CHECK (hours_at_maintenance >= 0),
  notes TEXT NULL,
  performed_by UUID NULL REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_field_maintenance_logs_field_performed
  ON field_maintenance_logs (field_id, performed_at DESC);

GRANT ALL PRIVILEGES ON field_maintenance_logs TO app_migrator;
GRANT SELECT, INSERT, UPDATE, DELETE ON field_maintenance_logs TO app_rw;
GRANT SELECT ON field_maintenance_logs TO readonly_report;

ALTER TABLE field_maintenance_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE field_maintenance_logs FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS field_maintenance_logs_staff_all ON field_maintenance_logs;
CREATE POLICY field_maintenance_logs_staff_all
  ON field_maintenance_logs
  FOR ALL
  TO app_rw
  USING (current_app_user_role() IN ('admin', 'owner', 'system'))
  WITH CHECK (current_app_user_role() IN ('admin', 'owner', 'system'));

DROP POLICY IF EXISTS field_maintenance_logs_readonly_select ON field_maintenance_logs;
CREATE POLICY field_maintenance_logs_readonly_select
  ON field_maintenance_logs
  FOR SELECT
  TO readonly_report
  USING (true);
