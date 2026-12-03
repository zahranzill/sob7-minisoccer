import { NextResponse } from 'next/server';
import { getAdminBookingDetail } from '@/modules/admin/booking-service';
import { isAuthError, requireRole } from '@/modules/auth/guards';

export async function GET(_request: Request, context: { params: Promise<{ kode: string }> }) {
  try {
    const actor = await requireRole(['admin', 'owner']);
    const { kode } = await context.params;
    const detailRes = await getAdminBookingDetail(actor, kode);

    if (!detailRes.ok) {
      return NextResponse.json(
        { error: detailRes.error, code: detailRes.code },
        { status: detailRes.status },
      );
    }

    if (!detailRes.data) {
      return NextResponse.json(
        { error: 'Booking tidak ditemukan.', code: 'BOOKING_NOT_FOUND' },
        { status: 404 },
      );
    }

    return NextResponse.json(
      {
        booking: detailRes.data.booking,
        payments: detailRes.data.payments,
        whatsappNumber: detailRes.data.whatsappNumber,
        venueName: detailRes.data.venueName ?? 'SOB.7 Mini Soccer',
        venueAddress: detailRes.data.venueAddress ?? 'Jl. Neglasari, Kec. Kadungora, Garut',
        cashierName: actor.name,
      },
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
