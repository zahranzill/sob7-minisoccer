-- 0010_whatsapp_admin_number.sql
-- Pembaruan nomor WhatsApp Admin resmi venue menjadi 085284661686 (6285284661686)

ALTER TABLE venue_settings
  ALTER COLUMN whatsapp_number SET DEFAULT '6285284661686';

UPDATE venue_settings
SET whatsapp_number = '6285284661686'
WHERE id = 1;
