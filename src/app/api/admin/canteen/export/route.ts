import { NextResponse } from 'next/server';
import { addIsoDays } from '@/lib/format';
import { handleRouteError } from '@/lib/security';
import { requireRole } from '@/modules/auth/guards';
import { getJakartaParts } from '@/modules/booking/pricing';
import {
  buildCanteenSalesReportCsv,
  buildCanteenSalesReportXlsx,
} from '@/modules/inventory/canteen-export';
import { buildCanteenSalesReportPdf } from '@/modules/inventory/canteen-pdf';
import { getCanteenInventoryOverview, resolveValidIsoDate } from '@/modules/inventory/service';
import { resolveReportPeriod, type ReportPeriodMode } from '@/modules/report/service';

export async function GET(request: Request) {
  try {
    const actor = await requireRole(['admin', 'owner']);
    const url = new URL(request.url);
    const now = new Date();
    const todayDate = getJakartaParts(now).localDate;

    const rawFormat = url.searchParams.get('format');
    const format = rawFormat === 'xlsx' ? 'xlsx' : rawFormat === 'csv' ? 'csv' : 'pdf';

    const rawMode = url.searchParams.get('mode');
    const rawMonth = url.searchParams.get('month') ?? undefined;
    const rawFrom = url.searchParams.get('from') ?? undefined;
    const rawTo = url.searchParams.get('to') ?? undefined;

    const mode: ReportPeriodMode =
      rawMode === 'monthly' || rawMode === 'range' || rawMode === 'daily'
        ? rawMode
        : rawMonth && /^\d{4}-\d{2}$/.test(rawMonth)
          ? 'monthly'
          : rawFrom || rawTo
            ? 'range'
            : 'daily';

    const selectedDate = resolveValidIsoDate(url.searchParams.get('date') ?? undefined, todayDate);
    const selectedMonth = rawMonth && /^\d{4}-\d{2}$/.test(rawMonth) ? rawMonth : todayDate.slice(0, 7);
    const selectedTo = resolveValidIsoDate(rawTo, selectedDate);
    const selectedFrom = resolveValidIsoDate(rawFrom, addIsoDays(selectedTo, -6));

    const period = resolveReportPeriod(
      {
        mode,
        date: selectedDate,
        month: selectedMonth,
        from: selectedFrom,
        to: selectedTo,
      },
      null,
      now,
    );

    const overviewRes = await getCanteenInventoryOverview(
      actor,
      { date: period.toDate, fromDate: period.fromDate, toDate: period.toDate },
      undefined,
      now,
    );

    if (!overviewRes.ok) {
      return NextResponse.json(
        { error: overviewRes.error, code: overviewRes.code },
        { status: overviewRes.status },
      );
    }

    const periodSlug =
      overviewRes.data.fromDate === overviewRes.data.toDate
        ? overviewRes.data.toDate ?? selectedDate
        : `${overviewRes.data.fromDate}-sd-${overviewRes.data.toDate}`;
    const baseName = `laporan-penjualan-kantin-sob7-${periodSlug}`;

    if (format === 'xlsx') {
      const xlsxBuffer = buildCanteenSalesReportXlsx(overviewRes.data);
      return new NextResponse(new Uint8Array(xlsxBuffer), {
        status: 200,
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': `attachment; filename="${baseName}.xlsx"`,
          'Cache-Control': 'no-store',
        },
      });
    }

    if (format === 'csv') {
      const csv = buildCanteenSalesReportCsv(overviewRes.data);
      return new NextResponse(csv, {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="${baseName}.csv"`,
          'Cache-Control': 'no-store',
        },
      });
    }

    const pdfBuffer = buildCanteenSalesReportPdf(overviewRes.data, {
      exportedByRole: actor.role === 'owner' ? 'owner' : 'admin',
      now,
    });

    return new NextResponse(new Uint8Array(pdfBuffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${baseName}.pdf"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    return handleRouteError(error, 'GET /api/admin/canteen/export');
  }
}
