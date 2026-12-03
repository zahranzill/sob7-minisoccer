import { NextResponse } from 'next/server';
import { handleRouteError } from '@/lib/security';
import { isAuthError, requireAuth } from '@/modules/auth/guards';
import { getPaymentProofBinary } from '@/modules/payment/service';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireAuth();
    const { id } = await context.params;
    if (!UUID_REGEX.test(id)) {
      return NextResponse.json({ error: 'ID pembayaran tidak valid.' }, { status: 400 });
    }

    const proof = await getPaymentProofBinary(user, id);
    if (!proof) {
      return NextResponse.json({ error: 'Bukti transfer tidak ditemukan.' }, { status: 404 });
    }

    const safeDownloadName = proof.fileName.replace(/["\r\n]/g, '');
    return new NextResponse(new Uint8Array(proof.data), {
      status: 200,
      headers: {
        'Content-Type': proof.mimeType,
        'Content-Disposition': `inline; filename="${safeDownloadName}"`,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (error) {
    if (isAuthError(error)) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.statusCode },
      );
    }
    return handleRouteError(error, 'GET /api/payments/[id]/proof');
  }
}
