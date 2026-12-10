-- 0021_canteen_item_photos.sql
-- Menyimpan foto produk per barang di pengelolaan kantin secara aman di PostgreSQL.

ALTER TABLE canteen_items
  ADD COLUMN IF NOT EXISTS photo_file_name TEXT NULL,
  ADD COLUMN IF NOT EXISTS photo_mime_type TEXT NULL,
  ADD COLUMN IF NOT EXISTS photo_file_size INTEGER NULL CHECK (photo_file_size IS NULL OR (photo_file_size > 0 AND photo_file_size <= 5242880)),
  ADD COLUMN IF NOT EXISTS photo_data BYTEA NULL,
  ADD COLUMN IF NOT EXISTS photo_updated_at TIMESTAMPTZ NULL;
