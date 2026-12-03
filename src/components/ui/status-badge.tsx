import { cn } from 'cn';
import type { BookingStatus, PaymentRecordStatus, PaymentStatus, UserStatus } from '@/db/types';
import {
  getBookingStatusMeta,
  getPaymentRecordStatusMeta,
  getPaymentStatusMeta,
  getUserStatusMeta,
} from '@/lib/labels';

function renderPill(
  meta: { label: string; code: string; className: string },
  className?: string,
  showDot = true,
) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap',
        meta.className,
        className,
      )}
    >
      {showDot && (
        <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current opacity-80" />
      )}
      <span>{meta.label}</span>
      <span className="sr-only"> ({meta.code})</span>
    </span>
  );
}

export function BookingStatusBadge({
  status,
  className,
}: {
  status: BookingStatus;
  className?: string;
}) {
  return renderPill(getBookingStatusMeta(status), className);
}

export function PaymentStatusBadge({
  status,
  className,
}: {
  status: PaymentStatus;
  className?: string;
}) {
  return renderPill(getPaymentStatusMeta(status), className, false);
}

export function PaymentRecordStatusBadge({
  status,
  className,
}: {
  status: PaymentRecordStatus;
  className?: string;
}) {
  return renderPill(getPaymentRecordStatusMeta(status), className, false);
}

export function UserStatusBadge({ status, className }: { status: UserStatus; className?: string }) {
  return renderPill(getUserStatusMeta(status), className);
}
