-- 0024_close_order_23.sql
-- Pembaruan waktu Close Order (tutup) menjadi pukul 23:00 WIB (slot terakhir 23:00 - 00:00 WIB):
-- 1. Jam operasional 07:00 - 24:00 (tutup 00:00 WIB, slot mulai terakhir 23:00 - 00:00 WIB).
-- 2. Rentang aturan tarif malam yang sebelumnya berakhir 23:00 diperpanjang menjadi 24:00 (00:00 WIB).

UPDATE operating_hours
SET close_time = '24:00:00'
WHERE day_of_week BETWEEN 0 AND 6
  AND close_time = '23:00:00';

UPDATE pricing_rules
SET end_time = '24:00:00'
WHERE field_id = 1
  AND is_active = true
  AND end_time = '23:00:00';
