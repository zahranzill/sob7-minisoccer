import { NextResponse } from 'next/server';
import { extractIpFromHeaders } from '@/lib/request-meta';
import { csrfForbiddenResponse, handleRouteError, verifySameOriginRequest } from '@/lib/security';
import { requireRole } from '@/modules/auth/guards';
import { adminResetCustomerPassword } from '@/modules/auth/service';

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!verifySameOriginRequest(request)) {
    return csrfForbiddenResponse();
  }

  try {
    const actor = await requireRole(['admin', 'owner']);
    const { id } = await context.params;

    let body: { reason?: unknown } = {};
    try {
      body = (await request.json()) as { reason?: unknown };
    } catch {
      return NextResponse.json({ error: 'Payload JSON tidak valid.' }, { status: 400 });
    }

    const result = await adminResetCustomerPassword(
      actor,
      { customerId: id, reason: body.reason },
      {
        ipAddress: extractIpFromHeaders(request.headers),
        userAgent: request.headers.get('user-agent'),
      },
    );

    if (!result.ok) {
      return NextResponse.json(
        { error: result.error, fieldErrors: result.fieldErrors },
        { status: result.status },
      );
    }

    return NextResponse.json({
      temporaryPassword: result.temporaryPassword,
      customer: result.customer,
    });
  } catch (error) {
    return handleRouteError(error, 'POST /api/admin/customers/[id]/reset-password');
  }
}
