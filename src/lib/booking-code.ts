import { randomInt } from 'node:crypto';

/**
 * Alfabet kode booking tanpa karakter membingungkan (tanpa O/0 dan I/1).
 */
export const BOOKING_CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export const BOOKING_CODE_REGEX = /^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6,8}$/;

export function generateBookingCode(length: 6 | 7 | 8 = 6): string {
  let code = '';
  for (let i = 0; i < length; i += 1) {
    code += BOOKING_CODE_ALPHABET[randomInt(BOOKING_CODE_ALPHABET.length)];
  }
  return code;
}

export function isValidBookingCode(code: string): boolean {
  return BOOKING_CODE_REGEX.test(code);
}
