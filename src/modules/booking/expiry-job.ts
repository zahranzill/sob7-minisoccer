import { PgBoss } from 'pg-boss';
import type { Pool } from 'pg';
import { getAppPool } from '@/db/pool';
import { env } from '@/lib/env';
import { logger } from '@/lib/logger';
import { runPaymentReconciliationJob } from '@/modules/payment/reconciliation';

export const BOOKING_EXPIRY_QUEUE = 'expire-booking-holds';
export const PAYMENT_RECONCILIATION_QUEUE = 'reconcile-payments';

export async function runExpireBookingHoldsJob(pool: Pool = getAppPool()): Promise<number> {
  const res = await pool.query<{ expired_count: number }>(
    'SELECT expire_stale_booking_holds(1::smallint, NULL) AS expired_count',
  );
  const count = res.rows[0]?.expired_count ?? 0;
  if (count > 0) {
    logger.info({ expiredCount: count }, 'Expired stale booking holds');
  }
  return count;
}

export async function startBookingExpiryWorker(
  connectionString: string = env.DATABASE_URL,
  pool?: Pool,
): Promise<PgBoss> {
  const boss = new PgBoss(connectionString);

  boss.on('error', (err) => {
    logger.error({ err }, 'pg-boss error');
  });

  await boss.start();
  await boss.createQueue(BOOKING_EXPIRY_QUEUE);
  await boss.schedule(BOOKING_EXPIRY_QUEUE, '* * * * *', {}, { tz: 'Asia/Jakarta' });
  await boss.work(BOOKING_EXPIRY_QUEUE, async () => {
    await runExpireBookingHoldsJob(pool);
  });

  await boss.createQueue(PAYMENT_RECONCILIATION_QUEUE);
  await boss.schedule(PAYMENT_RECONCILIATION_QUEUE, '0 2 * * *', {}, { tz: 'Asia/Jakarta' });
  await boss.work(PAYMENT_RECONCILIATION_QUEUE, async () => {
    if (
      process.env.NODE_ENV === 'production' &&
      (!process.env.MIDTRANS_SERVER_KEY || !process.env.MIDTRANS_CLIENT_KEY)
    ) {
      return;
    }
    await runPaymentReconciliationJob(undefined, pool);
  });

  logger.info(
    'pg-boss worker registered for 1-minute booking hold expiry and daily 02:00 WIB payment reconciliation',
  );
  return boss;
}
