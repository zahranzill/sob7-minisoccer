import argon2 from 'argon2';
import { randomInt } from 'node:crypto';
import { tryNormalizeIndonesianPhone } from '@/lib/phone';

const ARGON2_OPTIONS: argon2.HashOptions = {
  type: argon2.argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
};

const COMMON_PASSWORDS = new Set([
  'password',
  'password1',
  'password123',
  '12345678',
  '123456789',
  '1234567890',
  'qwerty123',
  'qwertyuiop',
  'admin123',
  'admin1234',
  'sob7soccer',
  'minisoccer',
  'indonesia1',
  '00000000',
  '11111111',
  'abc12345',
  'letmein1',
  'welcome1',
]);

const TEMP_PASSWORD_CHARSET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz';

// Hash pre-komputasi untuk dummy verification agar durasi login gagal seragam
let cachedDummyHash: string | undefined;

export interface PasswordPolicyResult {
  valid: boolean;
  error?: string;
}

export function validatePasswordPolicy(password: string, rawPhone?: string): PasswordPolicyResult {
  if (password.length < 8) {
    return { valid: false, error: 'Password minimal 8 karakter.' };
  }
  if (password.length > 128) {
    return { valid: false, error: 'Password maksimal 128 karakter.' };
  }
  if (!/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)) {
    return { valid: false, error: 'Password harus mengandung kombinasi huruf dan angka.' };
  }
  if (COMMON_PASSWORDS.has(password.toLowerCase())) {
    return { valid: false, error: 'Password terlalu umum. Gunakan kombinasi yang lebih kuat.' };
  }
  if (rawPhone) {
    const normalized = tryNormalizeIndonesianPhone(rawPhone);
    const strippedInput = rawPhone.trim().replace(/[\s\-().]/g, '');
    if (password === strippedInput || (normalized && password === normalized)) {
      return { valid: false, error: 'Password tidak boleh sama dengan nomor HP.' };
    }
  }
  return { valid: true };
}

export async function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, ARGON2_OPTIONS);
}

export async function verifyPassword(hash: string, password: string): Promise<boolean> {
  try {
    return await argon2.verify(hash, password);
  } catch {
    return false;
  }
}

export async function verifyDummyPassword(password: string): Promise<void> {
  if (!cachedDummyHash) {
    cachedDummyHash = await hashPassword('DummySob7Password99');
  }
  await verifyPassword(cachedDummyHash, password);
}

export function generateTemporaryPassword(length = 12): string {
  const safeLength = Math.max(10, length);
  // Pastikan kombinasi huruf dan angka selalu terpenuhi
  const digits = '23456789';
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz';
  const chars = [letters[randomInt(letters.length)]!, digits[randomInt(digits.length)]!];
  while (chars.length < safeLength) {
    chars.push(TEMP_PASSWORD_CHARSET[randomInt(TEMP_PASSWORD_CHARSET.length)]!);
  }
  // Fisher-Yates shuffle
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    const tmp = chars[i]!;
    chars[i] = chars[j]!;
    chars[j] = tmp;
  }
  return chars.join('');
}
