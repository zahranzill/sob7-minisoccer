import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { extractIpFromHeaders } from '@/lib/request-meta';
import { csrfForbiddenResponse, handleRouteError, verifySameOriginRequest } from '@/lib/security';
import { requireAuth } from '@/modules/auth/guards';
import { MockProvider, signMockWebhookPayload } from '@/modules/payment/provider';
import { getBookingPaymentOverview } from '@/modules/payment/service';
import { processPaymentWebhook } from '@/modules/payment/webhook';

const simulateSchema = z.object({
  bookingCode: z.string().trim().min(4).max(16),
  providerRef: z.string().trim().min(4).max(120),
  transactionStatus: z.enum(['PAID', 'FAILED', 'EXPIRED']),
  amount: z.number().int().positive().optional(),
});

export async function POST(request: Request) {
  if (process.env.NODE_ENV === 'production') {
    return NextResponse.json(
      { error: 'Simulasi pembayaran hanya aktif pada mode development.' },
      { status: 404 },
    );
  }

  if (!verifySameOriginRequest(request)) {
    return csrfForbiddenResponse();
  }

  try {
    const user = await requireAuth();

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: 'Payload JSON tidak valid.' }, { status: 400 });
    }

    const parsed = simulateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Data simulasi pembayaran tidak valid.' }, { status: 400 });
    }

    const overview = await getBookingPaymentOverview(user, parsed.data.bookingCode);
    if (!overview) {
      return NextResponse.json({ error: 'Booking tidak ditemukan.' }, { status: 404 });
    }

    const payment = overview.payments.find((p) => p.providerRef === parsed.data.providerRef);
    if (!payment || payment.provider !== 'mock') {
      return NextResponse.json(
        { error: 'Tagihan simulasi lokal tidak ditemukan untuk booking ini.' },
        { status: 404 },
      );
    }

    const rawBody = JSON.stringify({
      event_id: `mock-evt-${randomUUID()}`,
      order_id: payment.providerRef,
      gross_amount: parsed.data.amount ?? payment.amount,
      transaction_status: parsed.data.transactionStatus,
    });

    const headers = new Headers({
      'content-type': 'application/json',
      'x-mock-signature': signMockWebhookPayload(rawBody),
    });

    const result = await processPaymentWebhook(new MockProvider(), headers, rawBody, {
      ipAddress: extractIpFromHeaders(request.headers),
      userAgent: request.headers.get('user-agent'),
    });

    if (result.ok) {
      revalidatePath('/');
      revalidatePath('/jadwal');
      revalidatePath('/admin');
      revalidatePath('/admin/booking');
      revalidatePath('/admin/checkin');
      revalidatePath('/admin/pelanggan');
      revalidatePath('/admin/laporan');
      revalidatePath('/akun/booking');
    }

    return NextResponse.json(result, { status: result.status });
  } catch (error) {
    return handleRouteError(error, 'POST /api/payments/mock-simulate');
  }
}
