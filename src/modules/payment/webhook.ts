import type { Pool } from 'pg';
import { getAppPool } from '@/db/pool';
import { withDbContext } from '@/db/context';
import type { BookingStatus, PaymentRecordStatus, PaymentStatus } from '@/db/types';
import { writeAuditLog } from '@/lib/audit';
import { logger } from '@/lib/logger';
import { calculateMinimumDp } from '@/modules/booking/pricing';
import { parseTstzrangeBounds } from '@/modules/booking/schedule';
import { deductBookingWaterInTx } from '@/modules/inventory/service';
import { getVenueSettings } from '@/modules/venue/service';
import type { PaymentProvider } from './provider';

export type WebhookProcessResult =
  | {
      ok: true;
      status: 200;
      duplicate?: boolean;
      bookingStatus?: BookingStatus;
      paymentStatus?: PaymentStatus;
      needsAdminReview?: boolean;
    }
  | {
      ok: false;
      status: number;
      code: 'INVALID_SIGNATURE' | 'PAYMENT_NOT_FOUND' | 'AMOUNT_MISMATCH';
      error: string;
    };

export async function processPaymentWebhook(
  provider: PaymentProvider,
  headers: Headers,
  rawBody: string,
  meta: { ipAddress?: string | null; userAgent?: string | null } = {},
  pool: Pool = getAppPool(),
): Promise<WebhookProcessResult> {
  const verified = await provider.verifyWebhookSignature(headers, rawBody);
  if (
    !verified.valid ||
    !verified.eventId ||
    !verified.providerRef ||
    verified.amount === undefined
  ) {
    logger.warn(
      { provider: provider.name, reason: verified.reason },
      'Rejected payment webhook due to invalid signature or payload',
    );
    return {
      ok: false,
      status: 401,
      code: 'INVALID_SIGNATURE',
      error: verified.reason ?? 'Signature webhook tidak valid.',
    };
  }

  return withDbContext(
    { userId: null, role: 'system' },
    async (client) => {
      // Idempotency lock lewat webhook_events(event_id UNIQUE)
      const webhookIns = await client.query<{ id: string }>(
        `INSERT INTO webhook_events (provider, event_id, payload)
         VALUES ($1, $2, $3::jsonb)
         ON CONFLICT (event_id) DO NOTHING
         RETURNING id`,
        [provider.name, verified.eventId, JSON.stringify(verified.rawPayload ?? {})],
      );

      if (webhookIns.rowCount === 0) {
        logger.info(
          { provider: provider.name, eventId: verified.eventId },
          'Duplicate payment webhook ignored (idempotent)',
        );
        return { ok: true as const, status: 200, duplicate: true };
      }

      const webhookEventId = webhookIns.rows[0]!.id;

      const payRes = await client.query<{
        id: string;
        booking_id: string;
        amount: number;
        status: PaymentRecordStatus;
      }>(
        `SELECT id, booking_id, amount, status
         FROM payments
         WHERE provider_ref = $1
         FOR UPDATE`,
        [verified.providerRef],
      );

      const payment = payRes.rows[0];
      if (!payment) {
        logger.warn(
          { providerRef: verified.providerRef, eventId: verified.eventId },
          'Payment record not found for webhook',
        );
        return {
          ok: false as const,
          status: 404,
          code: 'PAYMENT_NOT_FOUND' as const,
          error: 'Transaksi pembayaran tidak ditemukan.',
        };
      }

      const bookingRes = await client.query<{
        id: string;
        code: string;
        status: BookingStatus;
        total_amount: number;
        paid_amount: number;
        payment_status: PaymentStatus;
        time_range?: string;
      }>(
        `SELECT id, code, status, total_amount, paid_amount, payment_status, time_range::text
         FROM bookings
         WHERE id = $1
         FOR UPDATE`,
        [payment.booking_id],
      );
      const booking = bookingRes.rows[0]!;

      // Validasi nominal harus cocok persis
      if (verified.amount !== payment.amount) {
        const note = `Selisih nominal webhook untuk ${verified.providerRef}: diharapkan ${payment.amount}, diterima ${verified.amount}`;
        logger.error(
          {
            providerRef: verified.providerRef,
            expected: payment.amount,
            received: verified.amount,
          },
          'Webhook amount mismatch',
        );

        await client.query(
          `UPDATE bookings
           SET needs_admin_review = true,
               review_note = $1,
               version = version + 1
           WHERE id = $2`,
          [note, booking.id],
        );

        await writeAuditLog(
          {
            actorId: null,
            actorRole: 'system',
            action: 'PAYMENT_AMOUNT_MISMATCH',
            entity: 'payments',
            entityId: payment.id,
            beforeData: { expectedAmount: payment.amount },
            afterData: {
              receivedAmount: verified.amount,
              providerRef: verified.providerRef,
              eventId: verified.eventId,
            },
            ipAddress: meta.ipAddress,
            userAgent: meta.userAgent,
          },
          client,
        );

        await client.query(`UPDATE webhook_events SET processed_at = now() WHERE id = $1`, [
          webhookEventId,
        ]);

        return {
          ok: false as const,
          status: 400,
          code: 'AMOUNT_MISMATCH' as const,
          error: 'Nominal pembayaran tidak cocok dengan tagihan.',
        };
      }

      const txStatus = verified.transactionStatus ?? 'PENDING';

      if (txStatus === 'FAILED' || txStatus === 'EXPIRED') {
        await client.query(
          `UPDATE payments
           SET status = $1, raw_payload = $2::jsonb
           WHERE id = $3`,
          [txStatus, JSON.stringify(verified.rawPayload ?? {}), payment.id],
        );

        let nextBookingStatus: BookingStatus = booking.status;

        // Lepaskan hold jadwal seketika apabila DP/pembayaran awal gagal atau kedaluwarsa,
        // sehingga slot yang jam mainnya belum lewat dapat langsung dipilih & dibooking kembali.
        // Booking yang sudah CONFIRMED / CHECKED_IN (mis. pelunasan gagal) TIDAK dibatalkan.
        if (booking.status === 'PENDING_PAYMENT' && booking.paid_amount === 0) {
          nextBookingStatus = txStatus === 'EXPIRED' ? 'EXPIRED' : 'CANCELLED';
          const historyReason = txStatus === 'EXPIRED' ? 'PAYMENT_EXPIRED' : 'PAYMENT_FAILED';

          await client.query(
            `UPDATE bookings
             SET status = $1,
                 expires_at = now(),
                 version = version + 1
             WHERE id = $2`,
            [nextBookingStatus, booking.id],
          );

          await client.query(
            `INSERT INTO booking_status_history (booking_id, from_status, to_status, reason, changed_by)
             VALUES ($1, 'PENDING_PAYMENT', $2, $3, NULL)`,
            [booking.id, nextBookingStatus, historyReason],
          );
        }

        await writeAuditLog(
          {
            actorId: null,
            actorRole: 'system',
            action: 'PAYMENT_FAILED_OR_EXPIRED',
            entity: 'payments',
            entityId: payment.id,
            beforeData: { status: payment.status, bookingStatus: booking.status },
            afterData: {
              status: txStatus,
              bookingStatus: nextBookingStatus,
              eventId: verified.eventId,
            },
            ipAddress: meta.ipAddress,
            userAgent: meta.userAgent,
          },
          client,
        );

        await client.query(`UPDATE webhook_events SET processed_at = now() WHERE id = $1`, [
          webhookEventId,
        ]);

        return {
          ok: true as const,
          status: 200,
          bookingStatus: nextBookingStatus,
          paymentStatus: booking.payment_status,
        };
      }

      if (txStatus !== 'PAID') {
        await client.query(`UPDATE webhook_events SET processed_at = now() WHERE id = $1`, [
          webhookEventId,
        ]);
        return {
          ok: true as const,
          status: 200,
          bookingStatus: booking.status,
          paymentStatus: booking.payment_status,
        };
      }

      // Jika payment sudah PAID sebelumnya, jangan menambah paid_amount dua kali
      if (payment.status === 'PAID') {
        await client.query(`UPDATE webhook_events SET processed_at = now() WHERE id = $1`, [
          webhookEventId,
        ]);
        return {
          ok: true as const,
          status: 200,
          duplicate: true,
          bookingStatus: booking.status,
          paymentStatus: booking.payment_status,
        };
      }

      await client.query(
        `UPDATE payments
         SET status = 'PAID',
             paid_at = now(),
             raw_payload = $1::jsonb
         WHERE id = $2`,
        [JSON.stringify(verified.rawPayload ?? {}), payment.id],
      );

      const newPaidAmount = booking.paid_amount + payment.amount;
      const newPaymentStatus: PaymentStatus =
        newPaidAmount >= booking.total_amount ? 'PAID' : newPaidAmount > 0 ? 'PARTIAL' : 'UNPAID';

      // Kasus terlambat: booking sudah EXPIRED atau CANCELLED -> jangan dikonfirmasi diam-diam!
      if (booking.status === 'EXPIRED' || booking.status === 'CANCELLED') {
        const reviewNote = `Pembayaran Rp${payment.amount.toLocaleString('id-ID')} (${verified.providerRef}) diterima setelah booking berstatus ${booking.status}. Perlu tinjauan admin.`;

        await client.query(
          `UPDATE bookings
           SET paid_amount = $1,
               payment_status = $2,
               needs_admin_review = true,
               review_note = $3,
               version = version + 1
           WHERE id = $4`,
          [newPaidAmount, newPaymentStatus, reviewNote, booking.id],
        );

        await client.query(
          `INSERT INTO booking_status_history (booking_id, from_status, to_status, reason, changed_by)
           VALUES ($1, $2, $2, 'LATE_PAYMENT_NEEDS_REVIEW', NULL)`,
          [booking.id, booking.status],
        );

        await writeAuditLog(
          {
            actorId: null,
            actorRole: 'system',
            action: 'LATE_PAYMENT_NEEDS_REVIEW',
            entity: 'bookings',
            entityId: booking.id,
            beforeData: {
              status: booking.status,
              paidAmount: booking.paid_amount,
              paymentStatus: booking.payment_status,
            },
            afterData: {
              status: booking.status,
              paidAmount: newPaidAmount,
              paymentStatus: newPaymentStatus,
              needsAdminReview: true,
              providerRef: verified.providerRef,
            },
            ipAddress: meta.ipAddress,
            userAgent: meta.userAgent,
          },
          client,
        );

        await client.query(`UPDATE webhook_events SET processed_at = now() WHERE id = $1`, [
          webhookEventId,
        ]);

        return {
          ok: true as const,
          status: 200,
          bookingStatus: booking.status,
          paymentStatus: newPaymentStatus,
          needsAdminReview: true,
        };
      }

      const settings = await getVenueSettings(client);
      const bounds = booking.time_range ? parseTstzrangeBounds(booking.time_range) : null;
      const minDp = calculateMinimumDp(
        booking.total_amount,
        {
          mode: settings.dpMode,
          minPercent: settings.dpMinPercent,
          minAmount: settings.dpMinAmount,
          nightMinAmount: settings.dpNightMinAmount,
        },
        bounds ?? undefined,
      );

      let nextBookingStatus: BookingStatus = booking.status;

      if (booking.status === 'PENDING_PAYMENT') {
        if (newPaidAmount >= minDp) {
          nextBookingStatus = 'CONFIRMED';
          await client.query(
            `UPDATE bookings
             SET paid_amount = $1,
                 payment_status = $2,
                 status = 'CONFIRMED',
                 expires_at = NULL,
                 version = version + 1
             WHERE id = $3`,
            [newPaidAmount, newPaymentStatus, booking.id],
          );

          await client.query(
            `INSERT INTO booking_status_history (booking_id, from_status, to_status, reason, changed_by)
             VALUES ($1, 'PENDING_PAYMENT', 'CONFIRMED', 'PAYMENT_CONFIRMED', NULL)`,
            [booking.id],
          );

          await writeAuditLog(
            {
              actorId: null,
              actorRole: 'system',
              action: 'BOOKING_CONFIRMED_BY_PAYMENT',
              entity: 'bookings',
              entityId: booking.id,
              beforeData: {
                status: 'PENDING_PAYMENT',
                paidAmount: booking.paid_amount,
                paymentStatus: booking.payment_status,
              },
              afterData: {
                status: 'CONFIRMED',
                paidAmount: newPaidAmount,
                paymentStatus: newPaymentStatus,
                providerRef: verified.providerRef,
              },
              ipAddress: meta.ipAddress,
              userAgent: meta.userAgent,
            },
            client,
          );
        } else {
          // DP di bawah minimum -> booking TIDAK dikonfirmasi
          await client.query(
            `UPDATE bookings
             SET paid_amount = $1,
                 payment_status = $2,
                 version = version + 1
             WHERE id = $3`,
            [newPaidAmount, newPaymentStatus, booking.id],
          );

          await writeAuditLog(
            {
              actorId: null,
              actorRole: 'system',
              action: 'DP_BELOW_MINIMUM',
              entity: 'bookings',
              entityId: booking.id,
              beforeData: { paidAmount: booking.paid_amount },
              afterData: {
                paidAmount: newPaidAmount,
                minDpRequired: minDp,
                statusRemains: 'PENDING_PAYMENT',
              },
              ipAddress: meta.ipAddress,
              userAgent: meta.userAgent,
            },
            client,
          );
        }
      } else {
        // Pelunasan atau tambahan bayar pada booking CONFIRMED / CHECKED_IN
        await client.query(
          `UPDATE bookings
           SET paid_amount = $1,
               payment_status = $2,
               version = version + 1
           WHERE id = $3`,
          [newPaidAmount, newPaymentStatus, booking.id],
        );

        await writeAuditLog(
          {
            actorId: null,
            actorRole: 'system',
            action: 'BOOKING_PAYMENT_UPDATED',
            entity: 'bookings',
            entityId: booking.id,
            beforeData: {
              paidAmount: booking.paid_amount,
              paymentStatus: booking.payment_status,
            },
            afterData: {
              paidAmount: newPaidAmount,
              paymentStatus: newPaymentStatus,
              providerRef: verified.providerRef,
            },
            ipAddress: meta.ipAddress,
            userAgent: meta.userAgent,
          },
          client,
        );
      }

      await deductBookingWaterInTx({
        client,
        bookingId: booking.id,
        bookingCode: booking.code,
        timeRange: booking.time_range ?? '',
        bookingStatus: nextBookingStatus,
        paymentStatus: newPaymentStatus,
        triggerEvent: 'PAID',
        actorId: null,
        actorRole: 'system',
      });

      await client.query(`UPDATE webhook_events SET processed_at = now() WHERE id = $1`, [
        webhookEventId,
      ]);

      return {
        ok: true as const,
        status: 200,
        bookingStatus: nextBookingStatus,
        paymentStatus: newPaymentStatus,
        needsAdminReview: false,
      };
    },
    pool,
  );
}
