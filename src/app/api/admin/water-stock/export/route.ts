import { NextResponse } from 'next/server';
import { handleRouteError } from '@/lib/security';
import { requireRole } from '@/modules/auth/guards';
import { getJakartaParts } from '@/modules/booking/pricing';
import { getWaterStockOverview, resolveValidIsoDate } from '@/modules/inventory/service';
import { buildWaterStockReportPdf } from '@/modules/inventory/water-pdf';

export async function GET(request: Request) {
  try {
    const actor = await requireRole(['admin', 'owner']);
    const url = new URL(request.url);
    const now = new Date();
    const todayDate = getJakartaParts(now).localDate;
    const selectedDate = resolveValidIsoDate(url.searchParams.get('date') ?? undefined, todayDate);

    const overviewRes = await getWaterStockOverview(actor, { date: selectedDate }, undefined, now);
    if (!overviewRes.ok) {
      return NextResponse.json(
        {
          error: overviewRes.error,
          code: overviewRes.code,
        },
        { status: overviewRes.status },
      );
    }

    const pdfBuffer = buildWaterStockReportPdf(overviewRes.data, {
      exportedByRole: actor.role === 'owner' ? 'owner' : 'admin',
      now,
    });

    return new NextResponse(new Uint8Array(pdfBuffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="laporan-stok-air-sob7-${selectedDate}.pdf"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    return handleRouteError(error, 'GET /api/admin/water-stock/export');
  }
}
