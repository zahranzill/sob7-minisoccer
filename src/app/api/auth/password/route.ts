import { NextResponse } from 'next/server';
import { extractIpFromHeaders } from '@/lib/request-meta';
import { csrfForbiddenResponse, handleRouteError, verifySameOriginRequest } from '@/lib/security';
import { requireAuth } from '@/modules/auth/guards';
import { changeOwnPassword } from '@/modules/auth/service';
import { setSessionCookie } from '@/modules/auth/session';

export async function POST(request: Request) {
  if (!verifySameOriginRequest(request)) {
    return csrfForbiddenResponse();
  }

  try {
    const user = await requireAuth({ allowMustChangePassword: true });

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: 'Payload JSON tidak valid.' }, { status: 400 });
    }

    const result = await changeOwnPassword(user, body, {
      ipAddress: extractIpFromHeaders(request.headers),
      userAgent: request.headers.get('user-agent'),
    });

    if (!result.ok) {
      return NextResponse.json(
        { error: result.error, fieldErrors: result.fieldErrors },
        { status: result.status },
      );
    }

    await setSessionCookie(result.session.rawToken, result.session.expiresAt);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleRouteError(error, 'POST /api/auth/password');
  }
}
