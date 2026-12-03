import type { BookingStatus, PaymentStatus } from '@/db/types';

export const ALLOWED_BOOKING_TRANSITIONS: Record<BookingStatus, readonly BookingStatus[]> = {
  PENDING_PAYMENT: ['CONFIRMED', 'EXPIRED', 'CANCELLED'],
  CONFIRMED: ['CHECKED_IN', 'COMPLETED', 'CANCELLED', 'NO_SHOW'],
  CHECKED_IN: ['COMPLETED'],
  COMPLETED: [],
  EXPIRED: [],
  CANCELLED: [],
  NO_SHOW: [],
};

export class BookingStateTransitionError extends Error {
  readonly code = 'INVALID_STATUS_TRANSITION' as const;
  readonly fromStatus: BookingStatus;
  readonly toStatus: BookingStatus;

  constructor(fromStatus: BookingStatus, toStatus: BookingStatus) {
    super(`Transisi status booking dari ${fromStatus} ke ${toStatus} tidak diizinkan.`);
    this.name = 'BookingStateTransitionError';
    this.fromStatus = fromStatus;
    this.toStatus = toStatus;
  }
}

export function canTransitionBookingStatus(from: BookingStatus, to: BookingStatus): boolean {
  return ALLOWED_BOOKING_TRANSITIONS[from].includes(to);
}

export function assertBookingTransition(from: BookingStatus, to: BookingStatus): void {
  if (!canTransitionBookingStatus(from, to)) {
    throw new BookingStateTransitionError(from, to);
  }
}

export function derivePaymentStatus(totalAmount: number, paidAmount: number): PaymentStatus {
  if (paidAmount <= 0) {
    return 'UNPAID';
  }
  if (paidAmount >= totalAmount) {
    return 'PAID';
  }
  return 'PARTIAL';
}
