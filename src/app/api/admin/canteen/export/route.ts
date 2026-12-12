import { NextResponse } from 'next/server';
import { addIsoDays } from '@/lib/format';
import { handleRouteError } from '@/lib/security';
import { requireRole } from '@/modules/auth/guards';
import { getJakartaParts } from '@/modules/booking/pricing';
import { buildCanteenSalesReportPdf } from '@/modules/inventory/canteen-pdf';
import { getCanteenInventoryOverview, resolveValidIsoDate } from '@/modules/inventory/service';

export async function GET(request: Request) {
  try {
    const actor = await requireRole(['admin', 'owner']);
    const url = new URL(request.url);
    const now = new Date();
    const todayDate = getJakartaParts(now).localDate;

    const mode = url.searchParams.get('mode') === 'range' ? 'range' : 'daily';
    const selectedDate = resolveValidIsoDate(url.searchParams.get('date') ?? undefined, todayDate);

    let fromDate = selectedDate;
    let toDate = selectedDate;

    if (mode === 'range') {
      toDate = resolveValidIsoDate(url.searchParams.get('to') ?? undefined, selectedDate);
      fromDate = resolveValidIsoDate(
        url.searchParams.get('from') ?? undefined,
        addIsoDays(toDate, -6),
      );
    }

    const overviewRes = await getCanteenInventoryOverview(
      actor,
      { date: toDate, fromDate, toDate },
      undefined,
      now,
    );

    if (!overviewRes.ok) {
      return NextResponse.json(
        { error: overviewRes.error, code: overviewRes.code },
        { status: overviewRes.status },
      );
    }

    const pdfBuffer = buildCanteenSalesReportPdf(overviewRes.data, {
      exportedByRole: actor.role === 'owner' ? 'owner' : 'admin',
      now,
    });

    const periodSlug =
      overviewRes.data.fromDate === overviewRes.data.toDate
        ? overviewRes.data.toDate ?? selectedDate
        : `${overviewRes.data.fromDate}-sd-${overviewRes.data.toDate}`;

    return new NextResponse(new Uint8Array(pdfBuffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="laporan-penjualan-kantin-sob7-${periodSlug}.pdf"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    return handleRouteError(error, 'GET /api/admin/canteen/export');
  }
}
