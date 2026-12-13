-- 0023_canteen_pos_and_prices.sql
-- Menambahkan harga satuan pada produk kantin serta tabel transaksi pembayaran kasir kantin
-- agar admin dapat mencatat penjualan multi-item, nama pelanggan, pembayaran, dan mencetak struk thermal.

ALTER TABLE canteen_items
  ADD COLUMN IF NOT EXISTS unit_price INTEGER NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'canteen_items_unit_price_chk'
  ) THEN
    ALTER TABLE canteen_items
      ADD CONSTRAINT canteen_items_unit_price_chk CHECK (unit_price >= 0);
  END IF;
END
$$;

CREATE TABLE IF NOT EXISTS canteen_sales (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  receipt_code TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  payment_method TEXT NOT NULL DEFAULT 'cash',
  total_amount INTEGER NOT NULL,
  paid_amount INTEGER NOT NULL,
  change_amount INTEGER NOT NULL DEFAULT 0,
  notes TEXT NULL,
  sale_date DATE NOT NULL DEFAULT ((now() AT TIME ZONE 'Asia/Jakarta')::date),
  cashier_id UUID NULL REFERENCES users(id) ON DELETE SET NULL,
  cashier_name TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT canteen_sales_receipt_nonempty_chk CHECK (char_length(trim(receipt_code)) >= 3),
  CONSTRAINT canteen_sales_customer_nonempty_chk CHECK (char_length(trim(customer_name)) >= 1),
  CONSTRAINT canteen_sales_method_chk CHECK (payment_method IN ('cash', 'transfer', 'qris')),
  CONSTRAINT canteen_sales_total_chk CHECK (total_amount >= 0),
  CONSTRAINT canteen_sales_paid_chk CHECK (paid_amount >= 0),
  CONSTRAINT canteen_sales_change_chk CHECK (change_amount >= 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_canteen_sales_receipt_code
  ON canteen_sales (receipt_code);

CREATE INDEX IF NOT EXISTS idx_canteen_sales_date_created
  ON canteen_sales (sale_date DESC, created_at DESC);

CREATE TABLE IF NOT EXISTS canteen_sale_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sale_id UUID NOT NULL REFERENCES canteen_sales(id) ON DELETE CASCADE,
  item_id UUID NULL REFERENCES canteen_items(id) ON DELETE SET NULL,
  item_name TEXT NOT NULL,
  item_unit TEXT NOT NULL,
  unit_price INTEGER NOT NULL,
  quantity INTEGER NOT NULL,
  subtotal INTEGER NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT canteen_sale_items_price_chk CHECK (unit_price >= 0),
  CONSTRAINT canteen_sale_items_qty_chk CHECK (quantity > 0),
  CONSTRAINT canteen_sale_items_subtotal_chk CHECK (subtotal >= 0)
);

CREATE INDEX IF NOT EXISTS idx_canteen_sale_items_sale_id
  ON canteen_sale_items (sale_id);

ALTER TABLE canteen_stock_movements
  ADD COLUMN IF NOT EXISTS sale_id UUID NULL REFERENCES canteen_sales(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_canteen_movements_sale_id
  ON canteen_stock_movements (sale_id)
  WHERE sale_id IS NOT NULL;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_migrator') THEN
    GRANT ALL PRIVILEGES ON TABLE canteen_sales, canteen_sale_items TO app_migrator;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_rw') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE canteen_sales, canteen_sale_items TO app_rw;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'readonly_report') THEN
    GRANT SELECT ON TABLE canteen_sales, canteen_sale_items TO readonly_report;
  END IF;
END
$$;

ALTER TABLE canteen_sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE canteen_sales FORCE ROW LEVEL SECURITY;

ALTER TABLE canteen_sale_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE canteen_sale_items FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS canteen_sales_staff_all ON canteen_sales;
CREATE POLICY canteen_sales_staff_all ON canteen_sales
  FOR ALL
  TO app_rw
  USING (current_app_user_role() IN ('admin', 'owner', 'system'))
  WITH CHECK (current_app_user_role() IN ('admin', 'owner', 'system'));

DROP POLICY IF EXISTS canteen_sales_readonly_select ON canteen_sales;
CREATE POLICY canteen_sales_readonly_select ON canteen_sales
  FOR SELECT
  TO readonly_report
  USING (true);

DROP POLICY IF EXISTS canteen_sale_items_staff_all ON canteen_sale_items;
CREATE POLICY canteen_sale_items_staff_all ON canteen_sale_items
  FOR ALL
  TO app_rw
  USING (current_app_user_role() IN ('admin', 'owner', 'system'))
  WITH CHECK (current_app_user_role() IN ('admin', 'owner', 'system'));

DROP POLICY IF EXISTS canteen_sale_items_readonly_select ON canteen_sale_items;
CREATE POLICY canteen_sale_items_readonly_select ON canteen_sale_items
  FOR SELECT
  TO readonly_report
  USING (true);
