import { NextResponse } from 'next/server';
import { isAuthError, requireRole } from '@/modules/auth/guards';
import { lookupCustomerByPhone } from '@/modules/admin/booking-service';

export async function GET(request: Request) {
  try {
    const actor = await requireRole(['admin', 'owner']);
    const url = new URL(request.url);
    const phone = url.searchParams.get('phone') ?? '';

    if (!phone.trim()) {
      return NextResponse.json(
        { error: 'Masukkan nomor HP untuk pencarian pelanggan.' },
        { status: 400 },
      );
    }

    const res = await lookupCustomerByPhone(actor, phone);
    if (!res.ok) {
      return NextResponse.json({ error: res.error, code: res.code }, { status: res.status });
    }

    return NextResponse.json({ customer: res.data }, { status: 200 });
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
