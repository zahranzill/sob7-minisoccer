import { NextResponse } from 'next/server';
import { logger } from '@/lib/logger';
import { isAuthError } from '@/modules/auth/guards';

export { buildSecurityHeaders, type SecurityHeaderEntry } from './security-headers';

function resolveAllowedOrigins(request: Request): Set<string> {
  const allowed = new Set<string>();
  const host =
    request.headers.get('x-forwarded-host')?.split(',')[0]?.trim() ??
    request.headers.get('host')?.trim();
  const proto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim();

  if (host) {
    if (proto) {
      allowed.add(`${proto}://${host}`.toLowerCase());
    }
    allowed.add(`http://${host}`.toLowerCase());
    allowed.add(`https://${host}`.toLowerCase());
  }

  const appUrl = process.env.NEXT_PUBLIC_APP_URL;
  if (appUrl) {
    try {
      allowed.add(new URL(appUrl).origin.toLowerCase());
    } catch {
      // Abaikan jika NEXT_PUBLIC_APP_URL belum valid
    }
  }

  return allowed;
}

/**
 * Guard CSRF same-origin untuk Route Handler mutasi berbasis cookie sesi.
 */
export function verifySameOriginRequest(request: Request): boolean {
  const secFetchSite = request.headers.get('sec-fetch-site')?.trim().toLowerCase();
  if (secFetchSite === 'cross-site') {
    return false;
  }

  const allowedOrigins = resolveAllowedOrigins(request);
  const originHeader = request.headers.get('origin')?.trim();
  if (originHeader) {
    if (originHeader.toLowerCase() === 'null') {
      return false;
    }
    try {
      return allowedOrigins.has(new URL(originHeader).origin.toLowerCase());
    } catch {
      return false;
    }
  }

  const refererHeader = request.headers.get('referer')?.trim();
  if (refererHeader) {
    try {
      return allowedOrigins.has(new URL(refererHeader).origin.toLowerCase());
    } catch {
      return false;
    }
  }

  return true;
}

export function csrfForbiddenResponse() {
  return NextResponse.json(
    { error: 'Permintaan lintas origin tidak diizinkan.', code: 'CSRF_ORIGIN_MISMATCH' },
    { status: 403 },
  );
}

export function handleRouteError(error: unknown, contextLabel: string) {
  if (
    typeof error === 'object' &&
    error !== null &&
    'digest' in error &&
    typeof (error as { digest?: unknown }).digest === 'string'
  ) {
    throw error;
  }
  if (isAuthError(error)) {
    return NextResponse.json(
      { error: error.message, code: error.code },
      { status: error.statusCode },
    );
  }
  logger.error({ err: error, context: contextLabel }, 'Unhandled API route error');
  return NextResponse.json({ error: 'Terjadi kesalahan internal pada server.' }, { status: 500 });
}
