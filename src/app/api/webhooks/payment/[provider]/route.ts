import { revalidatePath } from 'next/cache';
import { NextResponse } from 'next/server';
import { extractIpFromHeaders } from '@/lib/request-meta';
import { MidtransProvider, MockProvider, type PaymentProvider } from '@/modules/payment/provider';
import { processPaymentWebhook } from '@/modules/payment/webhook';

export async function POST(request: Request, context: { params: Promise<{ provider: string }> }) {
  const { provider: providerParam } = await context.params;
  const rawBody = await request.text();

  let paymentProvider: PaymentProvider;
  if (providerParam === 'mock') {
    if (process.env.NODE_ENV === 'production') {
      return NextResponse.json(
        { ok: false, error: 'Provider mock tidak tersedia di production.' },
        { status: 404 },
      );
    }
    paymentProvider = new MockProvider();
  } else if (providerParam === 'midtrans') {
    const serverKey = process.env.MIDTRANS_SERVER_KEY;
    const clientKey = process.env.MIDTRANS_CLIENT_KEY;
    if (!serverKey || !clientKey) {
      return NextResponse.json(
        { ok: false, error: 'Konfigurasi Midtrans sandbox belum tersedia.' },
        { status: 503 },
      );
    }
    paymentProvider = new MidtransProvider(serverKey, clientKey);
  } else {
    return NextResponse.json(
      { ok: false, error: 'Provider pembayaran tidak dikenal.' },
      { status: 404 },
    );
  }

  const result = await processPaymentWebhook(paymentProvider, request.headers, rawBody, {
    ipAddress: extractIpFromHeaders(request.headers),
    userAgent: request.headers.get('user-agent'),
  });

  if (result.ok) {
    revalidatePath('/');
    revalidatePath('/jadwal');
    revalidatePath('/akun/booking');
    revalidatePath('/admin');
    revalidatePath('/admin/booking');
    revalidatePath('/admin/checkin');
  }

  return NextResponse.json(result, { status: result.status });
}
