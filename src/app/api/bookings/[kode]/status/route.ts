import { NextResponse } from 'next/server';
import { isAuthError, requireAuth } from '@/modules/auth/guards';
import { getBookingPaymentOverview } from '@/modules/payment/service';

export async function GET(_request: Request, context: { params: Promise<{ kode: string }> }) {
  try {
    const user = await requireAuth();
    const { kode } = await context.params;
    const overview = await getBookingPaymentOverview(user, kode);

    if (!overview) {
      return NextResponse.json({ error: 'Booking tidak ditemukan.' }, { status: 404 });
    }

    return NextResponse.json(
      { overview },
      {
        status: 200,
        headers: {
          'Cache-Control': 'no-store',
        },
      },
    );
  } catch (error) {
    if (isAuthError(error)) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.statusCode },
      );
    }
    throw error;
  }
}
