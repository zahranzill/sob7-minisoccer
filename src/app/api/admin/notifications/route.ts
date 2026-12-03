import { NextResponse } from 'next/server';
import { getAdminCheckinNotifications } from '@/modules/admin/booking-service';
import { isAuthError, requireRole } from '@/modules/auth/guards';

export async function GET() {
  try {
    const actor = await requireRole(['admin', 'owner']);
    const res = await getAdminCheckinNotifications(actor);
    if (!res.ok) {
      return NextResponse.json({ error: res.error, code: res.code }, { status: res.status });
    }

    return NextResponse.json(res.data, {
      status: 200,
      headers: {
        'Cache-Control': 'no-store',
      },
    });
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
