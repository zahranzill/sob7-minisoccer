import { NextResponse, type NextRequest } from 'next/server';
import { SESSION_COOKIE_NAME } from '@/modules/auth/session';

/**
 * Proxy Next.js 16 untuk pra-pengecekan optimistik keberadaan cookie sesi
 * pada rute terproteksi (/admin/* dan /akun/*).
 * Validasi sesi DB, peran RBAC, dan flag must_change_password dijalankan oleh guard server.
 */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const hasSessionCookie = Boolean(request.cookies.get(SESSION_COOKIE_NAME)?.value);

  if (!hasSessionCookie) {
    const loginUrl = new URL('/masuk', request.url);
    loginUrl.searchParams.set('next', `${pathname}${search}`);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/admin/:path*', '/akun/:path*'],
};
