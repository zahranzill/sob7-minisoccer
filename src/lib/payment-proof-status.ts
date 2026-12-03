import type { BookingStatus, PaymentRecordStatus, PaymentStatus, PaymentType } from '@/db/types';

export const REJECT_PROOF_REASON_PRESETS = [
  'Dana belum masuk ke mutasi rekening Owner',
  'Nominal transfer tidak sesuai dengan tagihan',
  'Foto atau screenshot bukti buram / terpotong',
  'Transfer ditujukan ke rekening yang salah',
  'Bukti transfer tidak valid atau sudah pernah digunakan',
] as const;

export interface ProofStatusBookingLike {
  status: BookingStatus;
  paymentStatus: PaymentStatus;
  paidAmount: number;
  remainingAmount?: number;
}

export interface ProofStatusPaymentLike {
  id: string;
  type: PaymentType;
  amount: number;
  status: PaymentRecordStatus;
  expiresAt?: string | null;
  paidAt?: string | null;
  createdAt?: string | null;
  proofSubmittedAt?: string | null;
  proofFileName?: string | null;
  proofRejectedReason?: string | null;
}

function getPaymentSortTimestamp(p: ProofStatusPaymentLike): number {
  const raw = p.paidAt ?? p.proofSubmittedAt ?? p.createdAt ?? null;
  if (!raw) return 0;
  const ms = new Date(raw).getTime();
  return Number.isFinite(ms) ? ms : 0;
}

/**
 * Menentukan status unggahan bukti transfer terbaru pada sebuah booking.
 * Penolakan lama (`FAILED` + `proofRejectedReason`) hanya dianggap aktif/unresolved
 * apabila belum ditimpa oleh unggahan bukti `PENDING` baru maupun pelunasan (`PAID`).
 */
export function resolveBookingProofState<T extends ProofStatusPaymentLike>(
  booking: ProofStatusBookingLike,
  payments: T[],
  activePendingPayment?: T | null,
): {
  submittedPendingProof: T | null;
  unresolvedRejectedProof: T | null;
} {
  const ordered = [...payments].sort((a, b) => {
    const diff = getPaymentSortTimestamp(b) - getPaymentSortTimestamp(a);
    return diff;
  });

  const submittedPendingProof =
    ordered.find((p) => p.status === 'PENDING' && Boolean(p.proofSubmittedAt)) ??
    (activePendingPayment?.proofSubmittedAt ? activePendingPayment : null);

  if (submittedPendingProof || booking.paymentStatus === 'PAID') {
    return {
      submittedPendingProof,
      unresolvedRejectedProof: null,
    };
  }

  const latestAttempt = ordered.find(
    (p) =>
      p.status === 'PAID' ||
      (p.status === 'PENDING' && Boolean(p.proofSubmittedAt)) ||
      (p.status === 'FAILED' && Boolean(p.proofRejectedReason)),
  );

  const unresolvedRejectedProof =
    latestAttempt && latestAttempt.status === 'FAILED' && Boolean(latestAttempt.proofRejectedReason)
      ? latestAttempt
      : null;

  return {
    submittedPendingProof: null,
    unresolvedRejectedProof,
  };
}

/**
 * Menentukan apakah alur pembayaran pada halaman checkout sedang berada dalam tahap
 * Pelunasan atau sudah selesai (DP terkonfirmasi / booking lunas) dan siap diarahkan
 * ke halaman Detail Tiket.
 */
export function resolveCheckoutFlowState<T extends ProofStatusPaymentLike>(
  booking: ProofStatusBookingLike,
  payments: T[],
  activePendingPayment?: T | null,
  requestedType?: PaymentType,
): {
  submittedPendingProof: T | null;
  unresolvedRejectedProof: T | null;
  isPelunasanFlow: boolean;
  isPaymentComplete: boolean;
} {
  const { submittedPendingProof, unresolvedRejectedProof } = resolveBookingProofState(
    booking,
    payments,
    activePendingPayment,
  );
  const remainingAmount = Math.max(0, booking.remainingAmount ?? 0);

  const isPelunasanFlow =
    booking.paymentStatus !== 'PAID' &&
    remainingAmount > 0 &&
    (requestedType === 'PELUNASAN' ||
      unresolvedRejectedProof?.type === 'PELUNASAN' ||
      submittedPendingProof?.type === 'PELUNASAN' ||
      activePendingPayment?.type === 'PELUNASAN');

  const isPaymentComplete =
    booking.paymentStatus === 'PAID' ||
    remainingAmount <= 0 ||
    ((booking.status === 'CONFIRMED' ||
      booking.status === 'CHECKED_IN' ||
      booking.status === 'COMPLETED') &&
      !isPelunasanFlow &&
      !submittedPendingProof);

  return {
    submittedPendingProof,
    unresolvedRejectedProof,
    isPelunasanFlow,
    isPaymentComplete,
  };
}
