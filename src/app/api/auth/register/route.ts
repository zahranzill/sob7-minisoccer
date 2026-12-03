import { NextResponse } from 'next/server';
import { registerIpRateLimiter } from '@/lib/rate-limit';
import { extractIpFromHeaders } from '@/lib/request-meta';
import { csrfForbiddenResponse, handleRouteError, verifySameOriginRequest } from '@/lib/security';
import { registerCustomer } from '@/modules/auth/service';
import { setSessionCookie } from '@/modules/auth/session';

export async function POST(request: Request) {
  if (!verifySameOriginRequest(request)) {
    return csrfForbiddenResponse();
  }

  const ipAddress = extractIpFromHeaders(request.headers);
  const limit = registerIpRateLimiter.consume(ipAddress ?? 'unknown');
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Terlalu banyak percobaan pendaftaran. Silakan coba lagi beberapa menit lagi.' },
      {
        status: 429,
        headers: { 'Retry-After': String(limit.retryAfterSeconds) },
      },
    );
  }

  try {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: 'Payload JSON tidak valid.' }, { status: 400 });
    }

    const result = await registerCustomer(body, {
      ipAddress,
      userAgent: request.headers.get('user-agent'),
    });

    if (!result.ok) {
      return NextResponse.json(
        { error: result.error, fieldErrors: result.fieldErrors },
        { status: result.status },
      );
    }

    await setSessionCookie(result.session.rawToken, result.session.expiresAt);
    return NextResponse.json(
      {
        user: {
          id: result.user.id,
          name: result.user.name,
          phone: result.user.phone,
          role: result.user.role,
        },
      },
      { status: 201 },
    );
  } catch (error) {
    return handleRouteError(error, 'POST /api/auth/register');
  }
}
