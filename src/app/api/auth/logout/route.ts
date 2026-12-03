import { NextResponse } from 'next/server';
import { csrfForbiddenResponse, handleRouteError, verifySameOriginRequest } from '@/lib/security';
import {
  clearSessionCookie,
  readSessionCookie,
  revokeSessionByToken,
} from '@/modules/auth/session';

export async function POST(request: Request) {
  if (!verifySameOriginRequest(request)) {
    return csrfForbiddenResponse();
  }

  try {
    const token = await readSessionCookie();
    if (token) {
      await revokeSessionByToken(token);
    }
    await clearSessionCookie();
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleRouteError(error, 'POST /api/auth/logout');
  }
}
