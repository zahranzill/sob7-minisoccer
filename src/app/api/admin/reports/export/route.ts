import { NextResponse } from 'next/server';
import { isAuthError, requireRole } from '@/modules/auth/guards';
import { parseReportBookingFilter } from '@/modules/report/config';
import { buildReportCsv, buildReportPdf, buildReportXlsx } from '@/modules/report/export';
import { getOperationalReport, type ReportPeriodMode } from '@/modules/report/service';

export async function GET(request: Request) {
  try {
    const actor = await requireRole(['admin', 'owner']);
    const url = new URL(request.url);
    const rawFormat = url.searchParams.get('format');
    const format = rawFormat === 'xlsx' ? 'xlsx' : rawFormat === 'pdf' ? 'pdf' : 'csv';
    const rawMode = url.searchParams.get('mode');
    const mode: ReportPeriodMode =
      rawMode === 'monthly' || rawMode === 'range' || rawMode === 'daily' ? rawMode : 'daily';
    const bookingFilter = parseReportBookingFilter(url.searchParams.get('bookingFilter'));

    const reportRes = await getOperationalReport(actor, {
      mode,
      date: url.searchParams.get('date') ?? undefined,
      month: url.searchParams.get('month') ?? undefined,
      from: url.searchParams.get('from') ?? undefined,
      to: url.searchParams.get('to') ?? undefined,
    });

    if (!reportRes.ok) {
      return NextResponse.json(
        { error: reportRes.error, code: reportRes.code },
        { status: reportRes.status },
      );
    }

    if (!reportRes.data.scope.canExport) {
      return NextResponse.json(
        { error: 'Peran Anda tidak memiliki izin mengekspor laporan.' },
        { status: 403 },
      );
    }

    const baseName = `laporan-sob7-${reportRes.data.period.fromDate}-sd-${reportRes.data.period.toDate}`;

    if (format === 'pdf') {
      const pdfBuffer = buildReportPdf(reportRes.data, {
        exportedByRole: actor.role === 'owner' ? 'owner' : 'admin',
        bookingFilter,
      });
      return new NextResponse(new Uint8Array(pdfBuffer), {
        status: 200,
        headers: {
          'Content-Type': 'application/pdf',
          'Content-Disposition': `attachment; filename="${baseName}.pdf"`,
          'Cache-Control': 'no-store',
        },
      });
    }

    if (format === 'xlsx') {
      const buffer = buildReportXlsx(reportRes.data);
      return new NextResponse(new Uint8Array(buffer), {
        status: 200,
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': `attachment; filename="${baseName}.xlsx"`,
          'Cache-Control': 'no-store',
        },
      });
    }

    const csv = buildReportCsv(reportRes.data);
    return new NextResponse(csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${baseName}.csv"`,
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
