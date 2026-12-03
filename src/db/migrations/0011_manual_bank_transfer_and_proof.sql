-- 0011_manual_bank_transfer_and_proof.sql
-- Tambah informasi rekening bank Owner pada venue_settings, penyimpanan bukti transfer pada payments,
-- serta kebijakan RLS agar pelanggan dapat mengunggah bukti transfer pada transaksi miliknya.

ALTER TABLE venue_settings
  ADD COLUMN IF NOT EXISTS bank_name TEXT NOT NULL DEFAULT 'BCA',
  ADD COLUMN IF NOT EXISTS bank_account_number TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS bank_account_holder TEXT NOT NULL DEFAULT 'Owner SOB.7 Mini Soccer';

ALTER TABLE payments
  ADD COLUMN IF NOT EXISTS proof_submitted_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS proof_sender_name TEXT NULL,
  ADD COLUMN IF NOT EXISTS proof_notes TEXT NULL,
  ADD COLUMN IF NOT EXISTS proof_file_name TEXT NULL,
  ADD COLUMN IF NOT EXISTS proof_mime_type TEXT NULL,
  ADD COLUMN IF NOT EXISTS proof_file_size INTEGER NULL,
  ADD COLUMN IF NOT EXISTS proof_data BYTEA NULL,
  ADD COLUMN IF NOT EXISTS proof_rejected_reason TEXT NULL;

CREATE INDEX IF NOT EXISTS idx_payments_pending_proof_review
  ON payments (status, proof_submitted_at)
  WHERE status = 'PENDING' AND proof_submitted_at IS NOT NULL;

DROP POLICY IF EXISTS payments_customer_update ON payments;
CREATE POLICY payments_customer_update ON payments
  FOR UPDATE
  TO app_rw
  USING (
    current_app_user_role() = 'customer'
    AND EXISTS (
      SELECT 1 FROM bookings b
      WHERE b.id = payments.booking_id
        AND b.user_id = current_app_user_id()
    )
  )
  WITH CHECK (
    current_app_user_role() = 'customer'
    AND EXISTS (
      SELECT 1 FROM bookings b
      WHERE b.id = payments.booking_id
        AND b.user_id = current_app_user_id()
    )
  );
