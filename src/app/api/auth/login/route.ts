import { NextResponse } from 'next/server';
import { extractIpFromHeaders } from '@/lib/request-meta';
import { sanitizeRedirectPath } from '@/lib/redirect';
import { csrfForbiddenResponse, handleRouteError, verifySameOriginRequest } from '@/lib/security';
import { authenticateUser } from '@/modules/auth/service';
import { setSessionCookie } from '@/modules/auth/session';

export async function POST(request: Request) {
  if (!verifySameOriginRequest(request)) {
    return csrfForbiddenResponse();
  }

  try {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: 'Payload JSON tidak valid.' }, { status: 400 });
    }

    const result = await authenticateUser(body, {
      ipAddress: extractIpFromHeaders(request.headers),
      userAgent: request.headers.get('user-agent'),
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    await setSessionCookie(result.session.rawToken, result.session.expiresAt);

    const rawNext =
      body && typeof body === 'object' && 'next' in body
        ? String((body as { next?: unknown }).next ?? '')
        : '';
    const defaultDest =
      result.user.role === 'admin' || result.user.role === 'owner' ? '/admin' : '/';
    const redirectTo =
      result.user.mustChangePassword && result.user.role !== 'admin'
        ? result.user.role === 'owner'
          ? '/admin/ganti-password?wajib_ganti=1'
          : '/akun/profil?wajib_ganti=1'
        : sanitizeRedirectPath(rawNext, defaultDest);

    return NextResponse.json({
      user: {
        id: result.user.id,
        name: result.user.name,
        phone: result.user.phone,
        role: result.user.role,
        mustChangePassword: result.user.mustChangePassword,
      },
      redirectTo,
    });
  } catch (error) {
    return handleRouteError(error, 'POST /api/auth/login');
  }
}
