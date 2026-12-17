import type { Pool } from 'pg';
import { getAppPool } from '@/db/pool';
import { withDbContext } from '@/db/context';
import type {
  BookingStatus,
  PaymentMethod,
  PaymentRecordStatus,
  PaymentStatus,
  PaymentType,
} from '@/db/types';
import { writeAuditLog } from '@/lib/audit';
import { generateBookingCode } from '@/lib/booking-code';
import type { AuthUser } from '@/modules/auth/session';
import { calculateMinimumDp } from '@/modules/booking/pricing';
import { parseTstzrangeBounds } from '@/modules/booking/schedule';
import { getVenueSettings } from '@/modules/venue/service';
import { DEFAULT_OWNER_BANK_ACCOUNT } from '@/modules/venue/types';
import {
  detectSupportedImageMimeType,
  MAX_IMAGE_UPLOAD_BYTES,
  sanitizeImageFileName,
} from '@/lib/image-upload';
import { ManualTransferProvider, type PaymentProvider } from './provider';

export const MAX_TRANSFER_PROOF_BYTES = MAX_IMAGE_UPLOAD_BYTES; // 5 MB

export type TransferProofMimeType = 'image/png' | 'image/jpeg';

export function detectTransferProofMimeType(bytes: Uint8Array): TransferProofMimeType | null {
  const detected = detectSupportedImageMimeType(bytes);
  return detected === 'image/png' || detected === 'image/jpeg' ? detected : null;
}

function sanitizeProofFileName(rawName: string): string {
  return sanitizeImageFileName(rawName, 'bukti-transfer');
}

export interface PaymentRecordItem {
  id: string;
  bookingId: string;
  type: PaymentType;
  method: PaymentMethod;
  provider: string | null;
  providerRef: string | null;
  amount: number;
  status: PaymentRecordStatus;
  paymentUrl: string | null;
  expiresAt: string | null;
  paidAt: string | null;
  createdAt: string;
  proofSubmittedAt?: string | null;
  proofSenderName?: string | null;
  proofNotes?: string | null;
  proofFileName?: string | null;
  proofMimeType?: string | null;
  proofRejectedReason?: string | null;
  proofViewUrl?: string | null;
  cashierNotes?: string | null;
}

export interface BankTransferAccountInfo {
  bankName: string;
  accountNumber: string;
  accountHolder: string;
}

export interface BookingPaymentOverview {
  booking: {
    id: string;
    code: string;
    status: BookingStatus;
    paymentStatus: PaymentStatus;
    startAt: string;
    endAt: string;
    totalAmount: number;
    paidAmount: number;
    plannedPayAmount: number | null;
    minDpAmount: number;
    remainingAmount: number;
    expiresAt: string | null;
    needsAdminReview: boolean;
    reviewNote: string | null;
    policyVersion: string;
    customerName: string;
    customerPhone: string;
  };
  payments: PaymentRecordItem[];
  activePendingPayment: PaymentRecordItem | null;
  whatsappNumber: string;
  bankTransferAccount?: BankTransferAccountInfo;
}

export async function getBookingPaymentOverview(
  actor: AuthUser,
  code: string,
  pool: Pool = getAppPool(),
): Promise<BookingPaymentOverview | null> {
  return withDbContext(
    { userId: actor.id, role: actor.role },
    async (client) => {
      const bookingRes = await client.query<{
        id: string;
        code: string;
        status: BookingStatus;
        payment_status: PaymentStatus;
        time_range: string;
        total_amount: number;
        paid_amount: number;
        planned_pay_amount: number | null;
        expires_at: Date | null;
        needs_admin_review: boolean;
        review_note: string | null;
        policy_version: string;
        customer_name: string;
        customer_phone: string;
      }>(
        `SELECT
           id, code, status, payment_status, time_range::text,
           total_amount, paid_amount, planned_pay_amount, expires_at,
           needs_admin_review, review_note, policy_version,
           customer_name, customer_phone
         FROM bookings
         WHERE upper(code) = upper($1)
         LIMIT 1`,
        [code],
      );

      const row = bookingRes.rows[0];
      if (!row) return null;

      const [settings, paymentsRes] = await Promise.all([
        getVenueSettings(client),
        client.query<{
          id: string;
          booking_id: string;
          type: PaymentType;
          method: PaymentMethod;
          provider: string | null;
          provider_ref: string | null;
          amount: number;
          status: PaymentRecordStatus;
          payment_url: string | null;
          expires_at: Date | null;
          paid_at: Date | null;
          created_at: Date;
          proof_submitted_at: Date | null;
          proof_sender_name: string | null;
          proof_notes: string | null;
          proof_file_name: string | null;
          proof_mime_type: string | null;
          proof_rejected_reason: string | null;
          cashier_notes?: string | null;
        }>(
          `SELECT
             id, booking_id, type, method, provider, provider_ref,
             amount, status, payment_url, expires_at, paid_at, created_at,
             proof_submitted_at, proof_sender_name, proof_notes,
             proof_file_name, proof_mime_type, proof_rejected_reason,
             raw_payload->>'notes' AS cashier_notes
           FROM payments
           WHERE booking_id = $1
           ORDER BY created_at DESC`,
          [row.id],
        ),
      ]);

      const bounds = parseTstzrangeBounds(row.time_range);
      const minDpAmount = calculateMinimumDp(
        row.total_amount,
        {
          mode: settings.dpMode,
          minPercent: settings.dpMinPercent,
          minAmount: settings.dpMinAmount,
          nightMinAmount: settings.dpNightMinAmount,
        },
        bounds ?? undefined,
      );

      const payments: PaymentRecordItem[] = paymentsRes.rows.map((p) => ({
        id: p.id,
        bookingId: p.booking_id,
        type: p.type,
        method: p.method,
        provider: p.provider,
        providerRef: p.provider_ref,
        amount: p.amount,
        status: p.status,
        paymentUrl: p.payment_url,
        expiresAt: p.expires_at ? p.expires_at.toISOString() : null,
        paidAt: p.paid_at ? p.paid_at.toISOString() : null,
        createdAt: p.created_at.toISOString(),
        proofSubmittedAt: p.proof_submitted_at ? p.proof_submitted_at.toISOString() : null,
        proofSenderName: p.proof_sender_name,
        proofNotes: p.proof_notes,
        proofFileName: p.proof_file_name,
        proofMimeType: p.proof_mime_type,
        proofRejectedReason: p.proof_rejected_reason,
        proofViewUrl: p.proof_file_name ? `/api/payments/${encodeURIComponent(p.id)}/proof` : null,
        cashierNotes: p.cashier_notes ?? null,
      }));

      const nowMs = Date.now();
      const activePendingPayment =
        payments.find(
          (p) =>
            p.status === 'PENDING' &&
            (Boolean(p.proofSubmittedAt) ||
              !p.expiresAt ||
              new Date(p.expiresAt).getTime() > nowMs),
        ) ?? null;

      return {
        booking: {
          id: row.id,
          code: row.code,
          status: row.status,
          paymentStatus: row.payment_status,
          startAt: bounds ? bounds.startAt.toISOString() : '',
          endAt: bounds ? bounds.endAt.toISOString() : '',
          totalAmount: row.total_amount,
          paidAmount: row.paid_amount,
          plannedPayAmount: row.planned_pay_amount,
          minDpAmount,
          remainingAmount: Math.max(0, row.total_amount - row.paid_amount),
          expiresAt: row.expires_at ? row.expires_at.toISOString() : null,
          needsAdminReview: row.needs_admin_review,
          reviewNote: row.review_note,
          policyVersion: row.policy_version,
          customerName: row.customer_name,
          customerPhone: row.customer_phone,
        },
        payments,
        activePendingPayment,
        whatsappNumber: settings.whatsappNumber,
        bankTransferAccount: {
          bankName: settings.bankName?.trim() || DEFAULT_OWNER_BANK_ACCOUNT.bankName,
          accountNumber:
            settings.bankAccountNumber?.trim() || DEFAULT_OWNER_BANK_ACCOUNT.accountNumber,
          accountHolder:
            settings.bankAccountHolder?.trim() || DEFAULT_OWNER_BANK_ACCOUNT.accountHolder,
        },
      };
    },
    pool,
  );
}

export async function createOrGetPaymentCharge(
  actor: AuthUser,
  bookingCode: string,
  options: {
    requestedType?: PaymentType;
    meta?: { ipAddress?: string | null; userAgent?: string | null };
    provider?: PaymentProvider;
    pool?: Pool;
  } = {},
): Promise<
  { ok: true; payment: PaymentRecordItem } | { ok: false; status: number; error: string }
> {
  const dbPool = options.pool ?? getAppPool();
  const provider = options.provider ?? new ManualTransferProvider();

  return withDbContext(
    { userId: actor.id, role: actor.role },
    async (client) => {
      const bookingRes = await client.query<{
        id: string;
        code: string;
        status: BookingStatus;
        time_range?: string;
        total_amount: number;
        paid_amount: number;
        planned_pay_amount: number | null;
        expires_at: Date | null;
        customer_name: string;
        customer_phone: string;
      }>(
        `SELECT
           id, code, status, time_range::text, total_amount, paid_amount, planned_pay_amount,
           expires_at, customer_name, customer_phone
         FROM bookings
         WHERE upper(code) = upper($1)
         FOR UPDATE`,
        [bookingCode],
      );

      const booking = bookingRes.rows[0];
      if (!booking) {
        return { ok: false as const, status: 404, error: 'Booking tidak ditemukan.' };
      }

      const now = new Date();
      if (
        booking.status === 'PENDING_PAYMENT' &&
        booking.expires_at &&
        booking.expires_at.getTime() <= now.getTime()
      ) {
        await client.query(
          `UPDATE bookings SET status = 'EXPIRED', version = version + 1 WHERE id = $1`,
          [booking.id],
        );
        return {
          ok: false as const,
          status: 400,
          error: 'Batas waktu pembayaran booking telah kedaluwarsa.',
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
      const remaining = Math.max(0, booking.total_amount - booking.paid_amount);

      if (remaining <= 0) {
        return { ok: false as const, status: 400, error: 'Tagihan booking ini sudah lunas.' };
      }

      let paymentType: PaymentType;
      let amount: number;
      let expiresAt: Date;

      if (booking.status === 'PENDING_PAYMENT') {
        const planned = booking.planned_pay_amount ?? minDp;
        amount = Math.min(remaining, Math.max(minDp, planned));
        paymentType =
          options.requestedType ?? (amount >= booking.total_amount ? 'PELUNASAN' : 'DP');
        expiresAt = booking.expires_at ?? new Date(now.getTime() + settings.holdMinutes * 60_000);
      } else if (booking.status === 'CONFIRMED' || booking.status === 'CHECKED_IN') {
        paymentType = 'PELUNASAN';
        amount = remaining;
        expiresAt = new Date(now.getTime() + 60 * 60_000);
      } else {
        return {
          ok: false as const,
          status: 400,
          error: `Pembayaran tidak dapat dibuat untuk status booking ${booking.status}.`,
        };
      }

      // Gunakan ulang tagihan PENDING yang masih berlaku bila cocok (kecuali sudah ditolak / berbeda provider)
      const existingRes = await client.query<{
        id: string;
        booking_id: string;
        type: PaymentType;
        method: PaymentMethod;
        provider: string | null;
        provider_ref: string | null;
        amount: number;
        status: PaymentRecordStatus;
        payment_url: string | null;
        expires_at: Date | null;
        paid_at: Date | null;
        created_at: Date;
        proof_submitted_at: Date | null;
        proof_sender_name: string | null;
        proof_notes: string | null;
        proof_file_name: string | null;
        proof_mime_type: string | null;
        proof_rejected_reason: string | null;
      }>(
        `SELECT
           id, booking_id, type, method, provider, provider_ref,
           amount, status, payment_url, expires_at, paid_at, created_at,
           proof_submitted_at, proof_sender_name, proof_notes,
           proof_file_name, proof_mime_type, proof_rejected_reason
         FROM payments
         WHERE booking_id = $1
           AND type = $2
           AND amount = $3
           AND provider = $4
           AND status = 'PENDING'
           AND (proof_submitted_at IS NOT NULL OR expires_at IS NULL OR expires_at > now())
         ORDER BY created_at DESC
         LIMIT 1`,
        [booking.id, paymentType, amount, provider.name],
      );

      const existing = existingRes.rows[0];
      if (existing) {
        return {
          ok: true as const,
          payment: {
            id: existing.id,
            bookingId: existing.booking_id,
            type: existing.type,
            method: existing.method,
            provider: existing.provider,
            providerRef: existing.provider_ref,
            amount: existing.amount,
            status: existing.status,
            paymentUrl: existing.payment_url,
            expiresAt: existing.expires_at ? existing.expires_at.toISOString() : null,
            paidAt: existing.paid_at ? existing.paid_at.toISOString() : null,
            createdAt: existing.created_at.toISOString(),
            proofSubmittedAt: existing.proof_submitted_at
              ? existing.proof_submitted_at.toISOString()
              : null,
            proofSenderName: existing.proof_sender_name,
            proofNotes: existing.proof_notes,
            proofFileName: existing.proof_file_name,
            proofMimeType: existing.proof_mime_type,
            proofRejectedReason: existing.proof_rejected_reason,
            proofViewUrl: existing.proof_file_name
              ? `/api/payments/${encodeURIComponent(existing.id)}/proof`
              : null,
          },
        };
      }

      const providerRef = `SOB7-${booking.code}-${paymentType}-${generateBookingCode(6)}`;
      const charge = await provider.createCharge({
        bookingCode: booking.code,
        paymentId: providerRef,
        providerRef,
        type: paymentType,
        amount,
        customerName: booking.customer_name,
        customerPhone: booking.customer_phone,
        expiresAt,
      });

      const insertRes = await client.query<{
        id: string;
        booking_id: string;
        type: PaymentType;
        method: PaymentMethod;
        provider: string | null;
        provider_ref: string | null;
        amount: number;
        status: PaymentRecordStatus;
        payment_url: string | null;
        expires_at: Date | null;
        paid_at: Date | null;
        created_at: Date;
      }>(
        `INSERT INTO payments (
           booking_id, type, method, provider, provider_ref,
           amount, status, payment_url, expires_at, raw_payload
         )
         VALUES ($1, $2, 'online', $3, $4, $5, 'PENDING', $6, $7, $8::jsonb)
         RETURNING
           id, booking_id, type, method, provider, provider_ref,
           amount, status, payment_url, expires_at, paid_at, created_at`,
        [
          booking.id,
          paymentType,
          charge.provider,
          charge.providerRef,
          amount,
          charge.paymentUrl,
          charge.expiresAt.toISOString(),
          JSON.stringify(charge.rawPayload),
        ],
      );

      const p = insertRes.rows[0]!;
      await writeAuditLog(
        {
          actorId: actor.id,
          actorRole: actor.role,
          action: 'PAYMENT_CHARGE_CREATED',
          entity: 'payments',
          entityId: p.id,
          afterData: {
            bookingCode: booking.code,
            type: p.type,
            provider: p.provider,
            providerRef: p.provider_ref,
            amount: p.amount,
          },
          ipAddress: options.meta?.ipAddress,
          userAgent: options.meta?.userAgent,
        },
        client,
      );

      return {
        ok: true as const,
        payment: {
          id: p.id,
          bookingId: p.booking_id,
          type: p.type,
          method: p.method,
          provider: p.provider,
          providerRef: p.provider_ref,
          amount: p.amount,
          status: p.status,
          paymentUrl: p.payment_url,
          expiresAt: p.expires_at ? p.expires_at.toISOString() : null,
          paidAt: p.paid_at ? p.paid_at.toISOString() : null,
          createdAt: p.created_at.toISOString(),
          proofSubmittedAt: null,
          proofSenderName: null,
          proofNotes: null,
          proofFileName: null,
          proofMimeType: null,
          proofRejectedReason: null,
          proofViewUrl: null,
        },
      };
    },
    dbPool,
  );
}

export async function submitManualTransferProof(
  actor: AuthUser,
  input: {
    bookingCode: string;
    paymentId?: string;
    paymentChannel?: 'manual_transfer' | 'qris';
    senderName?: string;
    notes?: string;
    fileName: string;
    fileBytes: Uint8Array;
  },
  meta: { ipAddress?: string | null; userAgent?: string | null } = {},
  options: { pool?: Pool; now?: Date } = {},
): Promise<
  | { ok: true; paymentId: string; bookingCode: string; proofViewUrl: string }
  | { ok: false; status: number; error: string }
> {
  if (input.fileBytes.byteLength === 0) {
    return { ok: false, status: 400, error: 'File bukti transfer tidak boleh kosong.' };
  }
  if (input.fileBytes.byteLength > MAX_TRANSFER_PROOF_BYTES) {
    return { ok: false, status: 400, error: 'Ukuran file bukti transfer maksimal 5 MB.' };
  }

  const detectedMime = detectTransferProofMimeType(input.fileBytes);
  if (!detectedMime) {
    return {
      ok: false,
      status: 400,
      error: 'Format bukti transfer harus berupa gambar JPG, PNG, atau screenshot yang valid.',
    };
  }

  const safeFileName = sanitizeProofFileName(input.fileName);
  const paymentChannel = input.paymentChannel === 'qris' ? 'qris' : 'manual_transfer';
  const targetProvider = paymentChannel === 'qris' ? 'manual_qris' : 'manual_transfer';
  const senderName = input.senderName?.trim().slice(0, 120) || null;
  const notes = input.notes?.trim().slice(0, 240) || null;
  const now = options.now ?? new Date();
  const dbPool = options.pool ?? getAppPool();

  return withDbContext(
    { userId: actor.id, role: actor.role },
    async (client) => {
      const bookingRes = await client.query<{
        id: string;
        code: string;
        status: BookingStatus;
        time_range?: string;
        total_amount: number;
        paid_amount: number;
        planned_pay_amount: number | null;
        customer_name: string;
        customer_phone: string;
        expires_at: Date | null;
      }>(
        `SELECT
           id, code, status, time_range::text, total_amount, paid_amount, planned_pay_amount,
           customer_name, customer_phone, expires_at
         FROM bookings
         WHERE upper(code) = upper($1)
         FOR UPDATE`,
        [input.bookingCode],
      );

      const booking = bookingRes.rows[0];
      if (!booking) {
        return { ok: false as const, status: 404, error: 'Booking tidak ditemukan.' };
      }

      if (
        booking.status === 'PENDING_PAYMENT' &&
        booking.expires_at &&
        booking.expires_at.getTime() <= now.getTime()
      ) {
        await client.query(
          `UPDATE bookings
           SET status = 'EXPIRED', version = version + 1, updated_at = now()
           WHERE id = $1`,
          [booking.id],
        );
        return {
          ok: false as const,
          status: 400,
          error: 'Batas waktu pembayaran booking telah habis sebelum bukti diunggah.',
        };
      }

      if (
        booking.status !== 'PENDING_PAYMENT' &&
        booking.status !== 'CONFIRMED' &&
        booking.status !== 'CHECKED_IN'
      ) {
        return {
          ok: false as const,
          status: 400,
          error: `Bukti transfer tidak dapat diunggah pada status booking ${booking.status}.`,
        };
      }

      let paymentRes = input.paymentId
        ? await client.query<{
            id: string;
            amount: number;
            type: PaymentType;
            status: PaymentRecordStatus;
          }>(
            `SELECT id, amount, type, status
             FROM payments
             WHERE id = $1 AND booking_id = $2
             FOR UPDATE`,
            [input.paymentId, booking.id],
          )
        : await client.query<{
            id: string;
            amount: number;
            type: PaymentType;
            status: PaymentRecordStatus;
          }>(
            `SELECT id, amount, type, status
             FROM payments
             WHERE booking_id = $1 AND status = 'PENDING'
             ORDER BY created_at DESC
             LIMIT 1
             FOR UPDATE`,
            [booking.id],
          );

      const expectedPaymentType: PaymentType =
        booking.status === 'PENDING_PAYMENT' ? 'DP' : 'PELUNASAN';

      if (!paymentRes.rows[0] || paymentRes.rows[0].status !== 'PENDING') {
        paymentRes = await client.query<{
          id: string;
          amount: number;
          type: PaymentType;
          status: PaymentRecordStatus;
        }>(
          `SELECT id, amount, type, status
           FROM payments
           WHERE booking_id = $1 AND status = 'PENDING' AND type = $2
           ORDER BY created_at DESC
           LIMIT 1
           FOR UPDATE`,
          [booking.id, expectedPaymentType],
        );
      }

      let payment = paymentRes.rows[0];
      if (!payment || payment.status !== 'PENDING') {
        const remaining = Math.max(0, (booking.total_amount ?? 0) - (booking.paid_amount ?? 0));
        if (remaining <= 0) {
          return {
            ok: false as const,
            status: 400,
            error: 'Tagihan booking ini sudah lunas sehingga tidak perlu unggah bukti transfer.',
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
        const newType: PaymentType = booking.status === 'PENDING_PAYMENT' ? 'DP' : 'PELUNASAN';
        const planned = booking.planned_pay_amount ?? minDp;
        const newAmount =
          booking.status === 'PENDING_PAYMENT'
            ? Math.min(remaining, Math.max(minDp, planned))
            : remaining;
        const providerRef = `SOB7-${booking.code}-${newType}-${generateBookingCode(6)}`;
        const provider = new ManualTransferProvider();
        const charge = await provider.createCharge({
          bookingCode: booking.code,
          paymentId: providerRef,
          providerRef,
          type: newType,
          amount: newAmount,
          customerName: booking.customer_name ?? 'Pelanggan',
          customerPhone: booking.customer_phone ?? '-',
          expiresAt: new Date(now.getTime() + settings.holdMinutes * 60_000),
        });

        const insRes = await client.query<{
          id: string;
          amount: number;
          type: PaymentType;
          status: PaymentRecordStatus;
        }>(
          `INSERT INTO payments (
             booking_id, type, method, provider, provider_ref,
             amount, status, payment_url, expires_at, raw_payload,
             proof_submitted_at, proof_sender_name, proof_notes,
             proof_file_name, proof_mime_type, proof_file_size, proof_data
           )
           VALUES (
             $1, $2, 'online', $3, $4,
             $5, 'PENDING', $6, NULL, $7::jsonb,
             $8, $9, $10, $11, $12, $13, $14
           )
           RETURNING id, amount, type, status`,
          [
            booking.id,
            newType,
            targetProvider,
            charge.providerRef,
            newAmount,
            charge.paymentUrl,
            JSON.stringify({
              ...charge.rawPayload,
              channel: paymentChannel,
            }),
            now.toISOString(),
            senderName,
            notes,
            safeFileName,
            detectedMime,
            input.fileBytes.byteLength,
            Buffer.from(input.fileBytes),
          ],
        );
        payment = insRes.rows[0]!;
      } else {
        await client.query(
          `UPDATE payments
           SET provider = $9,
               proof_submitted_at = $2,
               proof_sender_name = $3,
               proof_notes = $4,
               proof_file_name = $5,
               proof_mime_type = $6,
               proof_file_size = $7,
               proof_data = $8,
               proof_rejected_reason = NULL,
               expires_at = NULL,
               updated_at = now()
           WHERE id = $1`,
          [
            payment.id,
            now.toISOString(),
            senderName,
            notes,
            safeFileName,
            detectedMime,
            input.fileBytes.byteLength,
            Buffer.from(input.fileBytes),
            targetProvider,
          ],
        );
      }

      const methodPhrase = paymentChannel === 'qris' ? 'pembayaran QRIS' : 'transfer';
      const reviewNote =
        payment.type === 'PELUNASAN'
          ? `Bukti ${methodPhrase} pelunasan telah diunggah pelanggan. Menunggu konfirmasi Admin.`
          : `Bukti ${methodPhrase} DP/awal telah diunggah pelanggan. Menunggu konfirmasi Admin.`;

      await client.query(
        `UPDATE bookings
         SET expires_at = CASE WHEN status = 'PENDING_PAYMENT' THEN NULL ELSE expires_at END,
             needs_admin_review = true,
             review_note = $2,
             version = version + 1,
             updated_at = now()
         WHERE id = $1`,
        [booking.id, reviewNote],
      );

      await writeAuditLog(
        {
          actorId: actor.id,
          actorRole: actor.role,
          action: 'TRANSFER_PROOF_SUBMITTED',
          entity: 'payments',
          entityId: payment.id,
          afterData: {
            bookingCode: booking.code,
            type: payment.type,
            amount: payment.amount,
            senderName,
            fileName: safeFileName,
            mimeType: detectedMime,
            fileSize: input.fileBytes.byteLength,
          },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        client,
      );

      return {
        ok: true as const,
        paymentId: payment.id,
        bookingCode: booking.code,
        proofViewUrl: `/api/payments/${encodeURIComponent(payment.id)}/proof`,
      };
    },
    dbPool,
  );
}

export async function getPaymentProofBinary(
  actor: AuthUser,
  paymentId: string,
  pool: Pool = getAppPool(),
): Promise<{ data: Buffer; mimeType: string; fileName: string } | null> {
  return withDbContext(
    { userId: actor.id, role: actor.role },
    async (client) => {
      const res = await client.query<{
        proof_data: Buffer | null;
        proof_mime_type: string | null;
        proof_file_name: string | null;
      }>(
        `SELECT proof_data, proof_mime_type, proof_file_name
         FROM payments
         WHERE id = $1
         LIMIT 1`,
        [paymentId],
      );
      const row = res.rows[0];
      if (!row?.proof_data || !row.proof_mime_type) {
        return null;
      }
      return {
        data: row.proof_data,
        mimeType: row.proof_mime_type,
        fileName: row.proof_file_name ?? 'bukti-transfer',
      };
    },
    pool,
  );
}
