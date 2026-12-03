-- 0013_owner_bank_account.sql
-- Pembaruan rekening bank resmi Owner untuk pembayaran transfer manual:
-- Bank BCA 1484817777 a.n. Indra Achdiat

ALTER TABLE venue_settings
  ALTER COLUMN bank_name SET DEFAULT 'BCA',
  ALTER COLUMN bank_account_number SET DEFAULT '1484817777',
  ALTER COLUMN bank_account_holder SET DEFAULT 'Indra Achdiat';

UPDATE venue_settings
SET bank_name = 'BCA',
    bank_account_number = '1484817777',
    bank_account_holder = 'Indra Achdiat'
WHERE id = 1;
