export type UserRole = 'customer' | 'admin' | 'owner';
export type UserStatus = 'ACTIVE' | 'INACTIVE' | 'SUSPENDED';
export type DayType = 'WEEKDAY' | 'WEEKEND' | 'HOLIDAY';

export type BookingStatus =
  | 'PENDING_PAYMENT'
  | 'CONFIRMED'
  | 'CHECKED_IN'
  | 'COMPLETED'
  | 'EXPIRED'
  | 'CANCELLED'
  | 'NO_SHOW';

export type PaymentStatus = 'UNPAID' | 'PARTIAL' | 'PAID';
export type BookingSource = 'online' | 'offline';
export type PaymentType = 'DP' | 'PELUNASAN';
export type PaymentMethod = 'online' | 'cash';
export type PaymentRecordStatus = 'PENDING' | 'PAID' | 'FAILED' | 'EXPIRED' | 'CANCELLED';

export interface DbContext {
  userId: string | null;
  role: UserRole | 'system';
}
