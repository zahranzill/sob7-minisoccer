-- 0012_canteen_and_booking_water.sql
-- Tabel inventaris kantin (tanpa pembayaran: hanya barang masuk dan keluar/terjual)
-- serta pengelolaan stok air per dus untuk pelanggan booking (otomatis berkurang saat lunas / check-in).

CREATE TABLE IF NOT EXISTS canteen_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Minuman',
  unit TEXT NOT NULL DEFAULT 'pcs',
  current_stock INTEGER NOT NULL DEFAULT 0,
  min_stock INTEGER NOT NULL DEFAULT 5,
  notes TEXT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_by UUID NULL REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT canteen_items_name_nonempty_chk CHECK (char_length(trim(name)) >= 2),
  CONSTRAINT canteen_items_current_stock_chk CHECK (current_stock >= 0),
  CONSTRAINT canteen_items_min_stock_chk CHECK (min_stock >= 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_canteen_items_name_lower
  ON canteen_items (lower(trim(name)));

CREATE INDEX IF NOT EXISTS idx_canteen_items_active_name
  ON canteen_items (is_active, name);

CREATE TABLE IF NOT EXISTS canteen_stock_movements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id UUID NOT NULL REFERENCES canteen_items(id) ON DELETE CASCADE,
  movement_type TEXT NOT NULL,
  quantity INTEGER NOT NULL,
  stock_before INTEGER NOT NULL,
  stock_after INTEGER NOT NULL,
  reason TEXT NOT NULL DEFAULT 'MANUAL',
  notes TEXT NULL,
  created_by UUID NULL REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT canteen_movements_type_chk CHECK (movement_type IN ('IN', 'OUT')),
  CONSTRAINT canteen_movements_quantity_chk CHECK (quantity > 0),
  CONSTRAINT canteen_movements_stock_before_chk CHECK (stock_before >= 0),
  CONSTRAINT canteen_movements_stock_after_chk CHECK (stock_after >= 0)
);

CREATE INDEX IF NOT EXISTS idx_canteen_movements_item_created
  ON canteen_stock_movements (item_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_canteen_movements_created
  ON canteen_stock_movements (created_at DESC);

CREATE TABLE IF NOT EXISTS water_stock_state (
  id SMALLINT PRIMARY KEY DEFAULT 1,
  item_name TEXT NOT NULL DEFAULT 'Air Mineral (Dus)',
  current_cartons INTEGER NOT NULL DEFAULT 0,
  min_alert_cartons INTEGER NOT NULL DEFAULT 10,
  updated_by UUID NULL REFERENCES users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT water_stock_singleton_chk CHECK (id = 1),
  CONSTRAINT water_stock_cartons_chk CHECK (current_cartons >= 0),
  CONSTRAINT water_stock_min_alert_chk CHECK (min_alert_cartons >= 0)
);

INSERT INTO water_stock_state (id, item_name, current_cartons, min_alert_cartons)
VALUES (1, 'Air Mineral (Dus)', 0, 10)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS water_stock_movements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  movement_type TEXT NOT NULL,
  trigger_event TEXT NULL,
  booking_id UUID NULL REFERENCES bookings(id) ON DELETE SET NULL,
  booking_code TEXT NULL,
  booking_hours INTEGER NULL,
  requested_cartons INTEGER NOT NULL,
  actual_cartons INTEGER NOT NULL,
  shortfall_cartons INTEGER NOT NULL DEFAULT 0,
  stock_before INTEGER NOT NULL,
  stock_after INTEGER NOT NULL,
  notes TEXT NULL,
  created_by UUID NULL REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT water_movements_type_chk CHECK (movement_type IN ('IN', 'OUT', 'BOOKING_DEDUCTION')),
  CONSTRAINT water_movements_trigger_chk CHECK (
    trigger_event IS NULL OR trigger_event IN ('PAID', 'CHECKED_IN', 'MANUAL')
  ),
  CONSTRAINT water_movements_hours_chk CHECK (booking_hours IS NULL OR booking_hours > 0),
  CONSTRAINT water_movements_requested_chk CHECK (requested_cartons > 0),
  CONSTRAINT water_movements_actual_chk CHECK (actual_cartons >= 0),
  CONSTRAINT water_movements_shortfall_chk CHECK (shortfall_cartons >= 0),
  CONSTRAINT water_movements_stock_before_chk CHECK (stock_before >= 0),
  CONSTRAINT water_movements_stock_after_chk CHECK (stock_after >= 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_water_movements_booking_deduction_unique
  ON water_stock_movements (booking_id)
  WHERE movement_type = 'BOOKING_DEDUCTION' AND booking_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_water_movements_created
  ON water_stock_movements (created_at DESC);

DROP TRIGGER IF EXISTS trg_canteen_items_updated_at ON canteen_items;
CREATE TRIGGER trg_canteen_items_updated_at
  BEFORE UPDATE ON canteen_items
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_water_stock_state_updated_at ON water_stock_state;
CREATE TRIGGER trg_water_stock_state_updated_at
  BEFORE UPDATE ON water_stock_state
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

GRANT ALL PRIVILEGES ON TABLE canteen_items TO app_migrator;
GRANT ALL PRIVILEGES ON TABLE canteen_stock_movements TO app_migrator;
GRANT ALL PRIVILEGES ON TABLE water_stock_state TO app_migrator;
GRANT ALL PRIVILEGES ON TABLE water_stock_movements TO app_migrator;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  canteen_items,
  canteen_stock_movements,
  water_stock_state,
  water_stock_movements
TO app_rw;

GRANT SELECT ON TABLE
  canteen_items,
  canteen_stock_movements,
  water_stock_state,
  water_stock_movements
TO readonly_report;

ALTER TABLE canteen_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE canteen_items FORCE ROW LEVEL SECURITY;

ALTER TABLE canteen_stock_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE canteen_stock_movements FORCE ROW LEVEL SECURITY;

ALTER TABLE water_stock_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE water_stock_state FORCE ROW LEVEL SECURITY;

ALTER TABLE water_stock_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE water_stock_movements FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS canteen_items_staff_all ON canteen_items;
CREATE POLICY canteen_items_staff_all ON canteen_items
  FOR ALL
  TO app_rw
  USING (current_app_user_role() IN ('admin', 'owner', 'system'))
  WITH CHECK (current_app_user_role() IN ('admin', 'owner', 'system'));

DROP POLICY IF EXISTS canteen_items_readonly_select ON canteen_items;
CREATE POLICY canteen_items_readonly_select ON canteen_items
  FOR SELECT
  TO readonly_report
  USING (true);

DROP POLICY IF EXISTS canteen_movements_staff_all ON canteen_stock_movements;
CREATE POLICY canteen_movements_staff_all ON canteen_stock_movements
  FOR ALL
  TO app_rw
  USING (current_app_user_role() IN ('admin', 'owner', 'system'))
  WITH CHECK (current_app_user_role() IN ('admin', 'owner', 'system'));

DROP POLICY IF EXISTS canteen_movements_readonly_select ON canteen_stock_movements;
CREATE POLICY canteen_movements_readonly_select ON canteen_stock_movements
  FOR SELECT
  TO readonly_report
  USING (true);

DROP POLICY IF EXISTS water_stock_state_staff_all ON water_stock_state;
CREATE POLICY water_stock_state_staff_all ON water_stock_state
  FOR ALL
  TO app_rw
  USING (current_app_user_role() IN ('admin', 'owner', 'system'))
  WITH CHECK (current_app_user_role() IN ('admin', 'owner', 'system'));

DROP POLICY IF EXISTS water_stock_state_readonly_select ON water_stock_state;
CREATE POLICY water_stock_state_readonly_select ON water_stock_state
  FOR SELECT
  TO readonly_report
  USING (true);

DROP POLICY IF EXISTS water_stock_movements_staff_all ON water_stock_movements;
CREATE POLICY water_stock_movements_staff_all ON water_stock_movements
  FOR ALL
  TO app_rw
  USING (current_app_user_role() IN ('admin', 'owner', 'system'))
  WITH CHECK (current_app_user_role() IN ('admin', 'owner', 'system'));

DROP POLICY IF EXISTS water_stock_movements_readonly_select ON water_stock_movements;
CREATE POLICY water_stock_movements_readonly_select ON water_stock_movements
  FOR SELECT
  TO readonly_report
  USING (true);
