const INDONESIA_MOBILE_E164_REGEX = /^\+628[1-9][0-9]{7,11}$/;

/**
 * Menormalisasi nomor HP Indonesia (08..., 628..., +628...) menjadi format E.164 +628...
 * Mengembalikan null bila format tidak valid.
 */
export function tryNormalizeIndonesianPhone(raw: string): string | null {
  const cleaned = raw.trim().replace(/[\s\-().]/g, '');
  if (!cleaned) {
    return null;
  }

  let normalized: string;
  if (cleaned.startsWith('+628')) {
    normalized = cleaned;
  } else if (cleaned.startsWith('628')) {
    normalized = `+${cleaned}`;
  } else if (cleaned.startsWith('08')) {
    normalized = `+62${cleaned.slice(1)}`;
  } else {
    return null;
  }

  return INDONESIA_MOBILE_E164_REGEX.test(normalized) ? normalized : null;
}

/**
 * Menormalisasi nomor HP Indonesia atau melempar Error bila format tidak valid.
 */
export function normalizeIndonesianPhone(raw: string): string {
  const normalized = tryNormalizeIndonesianPhone(raw);
  if (!normalized) {
    throw new Error('Format nomor HP tidak valid. Gunakan awalan 08, 628, atau +628.');
  }
  return normalized;
}
