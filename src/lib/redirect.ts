/**
 * Memastikan target redirect setelah login hanya berupa path relatif internal
 * untuk mencegah kerentanan open redirect.
 */
export function sanitizeRedirectPath(rawTarget: string | null | undefined, fallback = '/'): string {
  if (!rawTarget) {
    return fallback;
  }

  const trimmed = rawTarget.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.startsWith('/\\')) {
    return fallback;
  }

  const hasControlChar = Array.from(trimmed).some((ch) => {
    const code = ch.charCodeAt(0);
    return code < 32 || code === 127;
  });
  if (hasControlChar) {
    return fallback;
  }

  if (trimmed === '/masuk' || trimmed === '/daftar') {
    return fallback;
  }

  return trimmed;
}
