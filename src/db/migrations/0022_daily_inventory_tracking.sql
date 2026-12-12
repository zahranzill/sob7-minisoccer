-- 0022_daily_inventory_tracking.sql
-- Menambahkan kolom tanggal stok harian (WIB / Asia/Jakarta) pada mutasi kantin dan stok air dus
-- agar pencatatan, pelacakan stok berbeda tiap hari, dan ekspor laporan penjualan harian akurat.

ALTER TABLE canteen_stock_movements
  ADD COLUMN IF NOT EXISTS stock_date DATE;

UPDATE canteen_stock_movements
SET stock_date = (created_at AT TIME ZONE 'Asia/Jakarta')::date
WHERE stock_date IS NULL;

ALTER TABLE canteen_stock_movements
  ALTER COLUMN stock_date SET DEFAULT ((now() AT TIME ZONE 'Asia/Jakarta')::date),
  ALTER COLUMN stock_date SET NOT NULL;

CREATE INDEX IF NOT EXISTS idx_canteen_movements_stock_date
  ON canteen_stock_movements (stock_date DESC, created_at DESC);

ALTER TABLE water_stock_movements
  ADD COLUMN IF NOT EXISTS stock_date DATE;

UPDATE water_stock_movements
SET stock_date = (created_at AT TIME ZONE 'Asia/Jakarta')::date
WHERE stock_date IS NULL;

ALTER TABLE water_stock_movements
  ALTER COLUMN stock_date SET DEFAULT ((now() AT TIME ZONE 'Asia/Jakarta')::date),
  ALTER COLUMN stock_date SET NOT NULL;

CREATE INDEX IF NOT EXISTS idx_water_movements_stock_date
  ON water_stock_movements (stock_date DESC, created_at DESC);
