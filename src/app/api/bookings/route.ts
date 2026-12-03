import { revalidatePath } from 'next/cache';
import { NextResponse } from 'next/server';
import { bookingIpRateLimiter } from '@/lib/rate-limit';
import { extractIpFromHeaders } from '@/lib/request-meta';
import { csrfForbiddenResponse, handleRouteError, verifySameOriginRequest } from '@/lib/security';
import { requireAuth } from '@/modules/auth/guards';
import { createCustomerBooking } from '@/modules/booking/service';

export async function POST(request: Request) {
  if (!verifySameOriginRequest(request)) {
    return csrfForbiddenResponse();
  }

  const ipAddress = extractIpFromHeaders(request.headers);
  const limit = bookingIpRateLimiter.consume(ipAddress ?? 'unknown');
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Terlalu banyak permintaan booking dalam waktu singkat.' },
      {
        status: 429,
        headers: { 'Retry-After': String(limit.retryAfterSeconds) },
      },
    );
  }

  try {
    const user = await requireAuth();

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: 'Payload JSON tidak valid.' }, { status: 400 });
    }

    const result = await createCustomerBooking(user, body, {
      ipAddress,
      userAgent: request.headers.get('user-agent'),
    });

    if (!result.ok) {
      return NextResponse.json(
        { error: result.error, code: result.code, suggestions: result.suggestions },
        { status: result.status },
      );
    }

    revalidatePath('/jadwal');
    revalidatePath('/akun/booking');
    revalidatePath('/admin');
    revalidatePath('/admin/booking');
    revalidatePath('/admin/checkin');
    revalidatePath('/admin/pelanggan');

    return NextResponse.json({ booking: result.booking }, { status: 201 });
  } catch (error) {
    return handleRouteError(error, 'POST /api/bookings');
  }
}
