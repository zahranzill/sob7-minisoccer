import type { Pool } from 'pg';
import { getAppPool } from '@/db/pool';
import { withDbContext } from '@/db/context';
import type { PaymentRecordStatus } from '@/db/types';
import { writeAuditLog } from '@/lib/audit';
import { logger } from '@/lib/logger';
import { resolvePaymentProvider, type PaymentProvider } from './provider';

export interface ReconciliationMismatch {
  paymentId: string;
  bookingId: string;
  providerRef: string;
  localStatus: PaymentRecordStatus;
  providerStatus: PaymentRecordStatus;
  localAmount: number;
  providerAmount?: number;
}

export async function runPaymentReconciliationJob(
  provider: PaymentProvider = resolvePaymentProvider(),
  pool: Pool = getAppPool(),
): Promise<{ checked: number; mismatches: ReconciliationMismatch[] }> {
  return withDbContext(
    { userId: null, role: 'system' },
    async (client) => {
      const res = await client.query<{
        id: string;
        booking_id: string;
        provider_ref: string;
        amount: number;
        status: PaymentRecordStatus;
      }>(
        `SELECT id, booking_id, provider_ref, amount, status
         FROM payments
         WHERE method = 'online'
           AND provider = $1
           AND provider_ref IS NOT NULL
           AND created_at >= now() - interval '48 hours'
         ORDER BY created_at DESC`,
        [provider.name],
      );

      const mismatches: ReconciliationMismatch[] = [];

      for (const row of res.rows) {
        const remote = await provider.getStatus(row.provider_ref);
        const statusDiffers = remote.status !== row.status;
        const amountDiffers = remote.amount !== undefined && remote.amount !== row.amount;

        if (statusDiffers || amountDiffers) {
          const mismatch: ReconciliationMismatch = {
            paymentId: row.id,
            bookingId: row.booking_id,
            providerRef: row.provider_ref,
            localStatus: row.status,
            providerStatus: remote.status,
            localAmount: row.amount,
            providerAmount: remote.amount,
          };
          mismatches.push(mismatch);

          logger.warn(mismatch, 'Payment reconciliation discrepancy detected');

          await client.query(
            `UPDATE bookings
             SET needs_admin_review = true,
                 review_note = COALESCE(review_note || ' | ', '') || $1
             WHERE id = $2`,
            [
              `Selisih rekonsiliasi ${row.provider_ref}: lokal=${row.status}, provider=${remote.status}`,
              row.booking_id,
            ],
          );

          await writeAuditLog(
            {
              actorId: null,
              actorRole: 'system',
              action: 'PAYMENT_RECONCILIATION_MISMATCH',
              entity: 'payments',
              entityId: row.id,
              beforeData: { status: row.status, amount: row.amount },
              afterData: {
                providerStatus: remote.status,
                providerAmount: remote.amount ?? null,
                providerRef: row.provider_ref,
              },
            },
            client,
          );
        }
      }

      logger.info(
        { provider: provider.name, checked: res.rows.length, mismatchCount: mismatches.length },
        'Daily payment reconciliation completed',
      );

      return { checked: res.rows.length, mismatches };
    },
    pool,
  );
}
