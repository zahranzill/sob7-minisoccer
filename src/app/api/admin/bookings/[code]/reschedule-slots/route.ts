import { NextResponse } from 'next/server';
import { handleRouteError } from '@/lib/security';
import { requireRole } from '@/modules/auth/guards';
import { getJakartaParts } from '@/modules/booking/pricing';
import { getRescheduleSlotsForAdmin } from '@/modules/admin/booking-service';

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(
  request: Request,
  context: { params: Promise<{ code: string }> },
) {
  try {
    const actor = await requireRole(['admin']);
    const { code } = await context.params;
    const url = new URL(request.url);
    const rawDate = url.searchParams.get('date');
    const date =
      rawDate && ISO_DATE_REGEX.test(rawDate) ? rawDate : getJakartaParts(new Date()).localDate;

    const result = await getRescheduleSlotsForAdmin(actor, code, date);
    if (!result.ok) {
      return NextResponse.json(
        { error: result.error, code: result.code },
        { status: result.status },
      );
    }

    return NextResponse.json(result.data, {
      headers: {
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    return handleRouteError(error, 'GET /api/admin/bookings/[code]/reschedule-slots');
  }
}
