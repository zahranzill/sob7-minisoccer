import { NextResponse } from 'next/server';
import { isAuthError, requireRole } from '@/modules/auth/guards';
import { buildFieldMaintenancePdf, buildRefereeWorkloadPdf } from '@/modules/admin/operations-pdf';
import { getFieldAndRefereeOverview } from '@/modules/admin/operations-service';

export async function GET(request: Request) {
  try {
    const actor = await requireRole(['admin', 'owner']);
    const url = new URL(request.url);
    const exportType = url.searchParams.get('type');
    if (exportType !== 'maintenance' && exportType !== 'referee') {
      return NextResponse.json(
        { error: 'Parameter type harus bernilai maintenance atau referee.' },
        { status: 400 },
      );
    }

    const overviewRes = await getFieldAndRefereeOverview(actor, {
      fromDate: url.searchParams.get('from') ?? undefined,
      toDate: url.searchParams.get('to') ?? undefined,
      lookbackDays: exportType === 'referee' ? 30 : 14,
    });

    if (!overviewRes.ok) {
      return NextResponse.json(
        { error: overviewRes.error, code: overviewRes.code },
        { status: overviewRes.status },
      );
    }

    const { fromDate, toDate } = overviewRes.data;
    const exportedByRole = actor.role === 'owner' ? 'owner' : 'admin';

    if (exportType === 'maintenance') {
      const pdfBuffer = buildFieldMaintenancePdf(overviewRes.data, { exportedByRole });
      return new NextResponse(new Uint8Array(pdfBuffer), {
        status: 200,
        headers: {
          'Content-Type': 'application/pdf',
          'Content-Disposition': `attachment; filename="pemeliharaan-lapangan-sob7-${fromDate}-sd-${toDate}.pdf"`,
          'Cache-Control': 'no-store',
        },
      });
    }

    const q = url.searchParams.get('q') ?? undefined;
    const pdfBuffer = buildRefereeWorkloadPdf(overviewRes.data, { exportedByRole, q });
    return new NextResponse(new Uint8Array(pdfBuffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="rekap-jam-kerja-wasit-sob7-${fromDate}-sd-${toDate}.pdf"`,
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
