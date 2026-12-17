import { revalidatePath } from 'next/cache';
import { NextResponse } from 'next/server';
import { extractIpFromHeaders } from '@/lib/request-meta';
import { csrfForbiddenResponse, handleRouteError, verifySameOriginRequest } from '@/lib/security';
import { isAuthError, requireAuth } from '@/modules/auth/guards';
import { MAX_TRANSFER_PROOF_BYTES, submitManualTransferProof } from '@/modules/payment/service';

export async function POST(request: Request) {
  if (!verifySameOriginRequest(request)) {
    return csrfForbiddenResponse();
  }

  try {
    const user = await requireAuth();
    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      return NextResponse.json({ error: 'Format formulir upload tidak valid.' }, { status: 400 });
    }

    const bookingCode = String(formData.get('bookingCode') ?? '').trim();
    const paymentId = String(formData.get('paymentId') ?? '').trim() || undefined;
    const rawChannel = String(formData.get('paymentChannel') ?? '').trim().toLowerCase();
    const paymentChannel: 'manual_transfer' | 'qris' =
      rawChannel === 'qris' ? 'qris' : 'manual_transfer';
    const senderName = String(formData.get('senderName') ?? '').trim() || undefined;
    const notes = String(formData.get('notes') ?? '').trim() || undefined;
    const rawFile = formData.get('proofFile');

    if (!bookingCode) {
      return NextResponse.json({ error: 'Kode booking wajib diisi.' }, { status: 400 });
    }
    if (!(rawFile instanceof File) || rawFile.size === 0) {
      return NextResponse.json(
        { error: 'Pilih gambar bukti transfer (JPG, PNG, atau screenshot) terlebih dahulu.' },
        { status: 400 },
      );
    }
    if (rawFile.size > MAX_TRANSFER_PROOF_BYTES) {
      return NextResponse.json(
        { error: 'Ukuran file bukti transfer maksimal 5 MB.' },
        { status: 400 },
      );
    }

    const bytes = new Uint8Array(await rawFile.arrayBuffer());
    const result = await submitManualTransferProof(
      user,
      {
        bookingCode,
        paymentId,
        paymentChannel,
        senderName,
        notes,
        fileName: rawFile.name,
        fileBytes: bytes,
      },
      {
        ipAddress: extractIpFromHeaders(request.headers),
        userAgent: request.headers.get('user-agent'),
      },
    );

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    revalidatePath('/');
    revalidatePath('/jadwal');
    revalidatePath('/akun/booking');
    revalidatePath(`/booking/${encodeURIComponent(result.bookingCode)}`);
    revalidatePath(`/booking/${encodeURIComponent(result.bookingCode)}/bayar`);
    revalidatePath('/admin');
    revalidatePath('/admin/booking');
    revalidatePath(`/admin/booking/${encodeURIComponent(result.bookingCode)}`);
    revalidatePath('/admin/checkin');

    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    if (isAuthError(error)) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.statusCode },
      );
    }
    return handleRouteError(error, 'POST /api/payments/transfer-proof');
  }
}
