import { formatIdr, formatJakartaDateTime, formatJakartaSchedule } from '@/lib/format';
import {
  getBookingSourceLabel,
  getBookingStatusMeta,
  getPaymentRecordStatusMeta,
  getPaymentStatusMeta,
  getPaymentTypeLabel,
} from '@/lib/labels';
import {
  CONTENT_W,
  PdfDocCanvas,
  drawHeaderBanner,
  drawKpiCardsRow,
  drawTableHeader,
  drawTableRow,
  serializePdfFromStreams,
  toPdfSafeText,
  type KpiCardSpec,
  type TableColumn,
} from '@/lib/pdf-canvas';
import {
  filterReportBookings,
  REPORT_BOOKING_FILTER_LABELS,
  type ReportBookingFilter,
} from './config';
import type { OperationalReportData, ReportPaymentRow } from './service';

function formatPdfIdr(amount: number): string {
  return toPdfSafeText(formatIdr(amount));
}

function describePaymentChannel(p: ReportPaymentRow): string {
  if (p.method === 'cash') return 'Tunai di Kasir';
  if (p.provider === 'manual_transfer') return 'Transfer Bank (Owner)';
  if (p.provider === 'manual_transfer_kasir') return 'Transfer Bank (Kasir)';
  if (p.provider === 'qris_kasir') return 'QRIS (Kasir)';
  return `Transfer / Online (${p.provider ?? 'web'})`;
}

/**
 * Menghasilkan file PDF (.pdf) A4 Landscape siap cetak/unduh yang memuat seluruh
 * ringkasan KPI, komposisi sumber/kanal/status, rekap harian, rincian booking,
 * serta rincian transaksi pembayaran sesuai cakupan peran dan filter yang aktif.
 */
export function buildReportPdf(
  report: OperationalReportData,
  options?: {
    exportedByRole?: 'admin' | 'owner';
    bookingFilter?: ReportBookingFilter;
    now?: Date;
  },
): Buffer {
  const isOwner = options?.exportedByRole === 'owner';
  const bookingFilter = options?.bookingFilter ?? 'all';
  const printedAt = formatJakartaDateTime((options?.now ?? new Date()).toISOString());
  const reportTitle = isOwner
    ? 'LAPORAN BISNIS & PERKEMBANGAN OMZET'
    : 'LAPORAN OPERASIONAL & KEUANGAN';
  const roleLabel = isOwner ? 'Pemilik (Owner)' : 'Admin / Kasir';

  const doc = new PdfDocCanvas(report.period.label, reportTitle);
  const { period, scope, metrics, dailySeries, payments } = report;
  const filteredBookings = filterReportBookings(report.bookings, bookingFilter);

  // --- Banner Header Halaman 1 ---
  drawHeaderBanner(doc, {
    title: reportTitle,
    subtitle: `Periode: ${period.fromDate} s.d. ${period.toDate} (${period.label})  |  Peran: ${roleLabel}  |  Dicetak: ${printedAt}`,
    badgeText:
      bookingFilter !== 'all' ? `Filter: ${REPORT_BOOKING_FILTER_LABELS[bookingFilter]}` : null,
  });

  // --- Bagian 1: Ringkasan Indikator Utama ---
  doc.drawSectionTitle('Ringkasan Indikator Utama', `Periode ${period.label}`);

  const kpiCards: KpiCardSpec[] = [
    {
      title: 'JUMLAH BOOKING',
      value: `${metrics.totalBookings} Pesanan`,
      detail: `Check-in: ${metrics.checkedInBookings} | Selesai: ${metrics.completedBookings} | Aktif: ${metrics.activeBookings}`,
      accent: '#2563eb',
    },
    {
      title: 'OKUPANSI LAPANGAN',
      value: `${metrics.occupancyPercent}%`,
      detail: `${metrics.bookedHours} jam terisi dari ${metrics.availableOperatingHours} jam buka`,
      accent: '#0284c7',
    },
  ];

  if (scope.canViewFinancialSummary) {
    kpiCards.push(
      {
        title: 'PENDAPATAN MASUK',
        value: formatPdfIdr(metrics.totalRevenue),
        detail: `DP: ${formatPdfIdr(metrics.dpReceived)} | Pelunasan: ${formatPdfIdr(metrics.settlementReceived)}`,
        accent: '#059669',
      },
      {
        title: 'SISA TAGIHAN & KANAL',
        value: formatPdfIdr(metrics.remainingReceivable),
        detail: `Transfer/Online: ${formatPdfIdr(metrics.onlineReceived)} | Tunai: ${formatPdfIdr(metrics.cashReceived)}`,
        accent: '#d97706',
      },
    );
  }

  drawKpiCardsRow(doc, kpiCards);

  // --- Bagian 2: Komposisi Sumber, Kanal Pembayaran & Status ---
  if (scope.canViewFinancialSummary && scope.canViewPaymentBreakdown) {
    doc.drawSectionTitle('Komposisi Sumber, Kanal & Status');

    const onlineBookings = report.bookings.filter((b) => b.source === 'online');
    const walkinBookings = report.bookings.filter((b) => b.source !== 'online');
    const onlineBookingSum = onlineBookings.reduce((s, b) => s + b.totalAmount, 0);
    const walkinBookingSum = walkinBookings.reduce((s, b) => s + b.totalAmount, 0);

    const paidPayments = payments.filter((p) => p.status === 'PAID');
    const isCashierNonCash = (provider: string | null) =>
      provider === 'manual_transfer_kasir' || provider === 'qris_kasir';
    const qrisWebPaid = paidPayments
      .filter((p) => p.method === 'online' && !isCashierNonCash(p.provider))
      .reduce((s, p) => s + p.amount, 0);
    const qrisKasirPaid = paidPayments
      .filter((p) => p.method === 'online' && isCashierNonCash(p.provider))
      .reduce((s, p) => s + p.amount, 0);
    const cashPaid = paidPayments
      .filter((p) => p.method === 'cash')
      .reduce((s, p) => s + p.amount, 0);

    const closedBookings =
      metrics.cancelledBookings + metrics.expiredBookings + metrics.noShowBookings;

    const mixCols: TableColumn[] = [
      { label: 'Kategori Analisis', width: 170 },
      { label: 'Rincian', width: 410 },
      { label: 'Total / Nilai', width: 190, align: 'right' },
    ];
    drawTableHeader(doc, mixCols);
    drawTableRow(
      doc,
      mixCols,
      [
        'Sumber Pemesanan',
        `Online: ${onlineBookings.length} booking (${formatPdfIdr(onlineBookingSum)})  |  Di Tempat (Kasir): ${walkinBookings.length} booking (${formatPdfIdr(walkinBookingSum)})`,
        `${report.bookings.length} Booking`,
      ],
      0,
    );
    drawTableRow(
      doc,
      mixCols,
      [
        'Kanal Pembayaran Masuk',
        `Transfer/Online Web: ${formatPdfIdr(qrisWebPaid)}  |  Transfer Kasir: ${formatPdfIdr(qrisKasirPaid)}  |  Tunai: ${formatPdfIdr(cashPaid)}`,
        formatPdfIdr(metrics.totalRevenue),
      ],
      1,
    );
    drawTableRow(
      doc,
      mixCols,
      [
        'Status Pemesanan',
        `Selesai: ${metrics.completedBookings}  |  Check-in: ${metrics.checkedInBookings}  |  Terkonfirmasi: ${metrics.confirmedBookings}  |  Pending: ${metrics.pendingPaymentBookings}  |  Batal/Habis: ${closedBookings}`,
        `Nilai Aktif: ${formatPdfIdr(metrics.totalBookingValue)}`,
      ],
      2,
    );
    doc.y += 14;
  }

  // --- Bagian 3: Rekapitulasi Harian ---
  if (dailySeries.length > 0) {
    doc.drawSectionTitle('Rekapitulasi Harian', `${dailySeries.length} Hari`);
    const dailyCols: TableColumn[] = scope.canViewFinancialSummary
      ? [
          { label: 'Tanggal', width: 100 },
          { label: 'Booking', width: 70, align: 'right' },
          { label: 'Jam Terisi', width: 95, align: 'right' },
          { label: 'Okupansi', width: 85, align: 'right' },
          { label: 'DP Masuk', width: 105, align: 'right' },
          { label: 'Pelunasan', width: 105, align: 'right' },
          { label: 'Transfer/Online', width: 105, align: 'right' },
          { label: 'Pendapatan Total', width: 105, align: 'right' },
        ]
      : [
          { label: 'Tanggal', width: 220 },
          { label: 'Booking', width: 180, align: 'right' },
          { label: 'Jam Terisi', width: 190, align: 'right' },
          { label: 'Okupansi', width: 180, align: 'right' },
        ];

    drawTableHeader(doc, dailyCols);
    dailySeries.forEach((point, idx) => {
      const row = scope.canViewFinancialSummary
        ? [
            point.date,
            String(point.bookingCount),
            `${point.bookedHours} / ${point.availableOperatingHours} jam`,
            `${point.occupancyPercent}%`,
            formatPdfIdr(point.dpAmount),
            formatPdfIdr(point.settlementAmount),
            formatPdfIdr(point.onlineAmount),
            formatPdfIdr(point.revenue),
          ]
        : [
            point.date,
            String(point.bookingCount),
            `${point.bookedHours} / ${point.availableOperatingHours} jam`,
            `${point.occupancyPercent}%`,
          ];
      drawTableRow(doc, dailyCols, row, idx);
    });
    doc.y += 14;
  }

  // --- Bagian 4: Tabel Rincian per Booking ---
  const filterNote =
    bookingFilter === 'all'
      ? `${filteredBookings.length} Data`
      : `${filteredBookings.length} Data (Filter: ${REPORT_BOOKING_FILTER_LABELS[bookingFilter]})`;
  doc.drawSectionTitle('Rincian per Booking', filterNote);

  const bookingCols: TableColumn[] = scope.canViewFinancialSummary
    ? [
        { label: 'Kode', width: 58 },
        { label: 'Jadwal Main (WIB)', width: 148 },
        { label: 'Pelanggan', width: 150 },
        { label: 'Sumber', width: 58 },
        { label: 'Status', width: 126 },
        { label: 'Total', width: 78, align: 'right' },
        { label: 'Dibayar', width: 76, align: 'right' },
        { label: 'Sisa', width: 76, align: 'right' },
      ]
    : [
        { label: 'Kode', width: 90 },
        { label: 'Jadwal Main (WIB)', width: 210 },
        { label: 'Pelanggan', width: 220 },
        { label: 'Sumber', width: 90 },
        { label: 'Status', width: 160 },
      ];

  drawTableHeader(doc, bookingCols);
  if (filteredBookings.length === 0) {
    drawTableRow(
      doc,
      [{ label: 'Keterangan', width: CONTENT_W }],
      [`Belum ada data booking untuk kategori ini pada periode ${period.label}.`],
      0,
    );
  } else {
    filteredBookings.forEach((b, idx) => {
      const bookingLabel = getBookingStatusMeta(b.status).label;
      const payLabel = getPaymentStatusMeta(b.paymentStatus).label;
      const customerLabel = `${b.customerName} (${b.customerPhone})`;
      const scheduleLabel = formatJakartaSchedule(b.startAt, b.endAt);
      const sourceLabel = getBookingSourceLabel(b.source);
      const statusCombined = `${bookingLabel} | ${payLabel}`;

      const vals = scope.canViewFinancialSummary
        ? [
            b.code,
            scheduleLabel,
            customerLabel,
            sourceLabel,
            statusCombined,
            formatPdfIdr(b.totalAmount),
            formatPdfIdr(b.paidAmount),
            formatPdfIdr(b.remainingAmount),
          ]
        : [b.code, scheduleLabel, customerLabel, sourceLabel, statusCombined];

      drawTableRow(doc, bookingCols, vals, idx, {
        colFonts: scope.canViewFinancialSummary
          ? ['F3', 'F1', 'F1', 'F1', 'F1', 'F1', 'F2', 'F2']
          : ['F3', 'F1', 'F1', 'F1', 'F1'],
      });
    });

    if (scope.canViewFinancialSummary) {
      const sumTotal = filteredBookings.reduce((s, b) => s + b.totalAmount, 0);
      const sumPaid = filteredBookings.reduce((s, b) => s + b.paidAmount, 0);
      const sumRemaining = filteredBookings.reduce((s, b) => s + b.remainingAmount, 0);
      drawTableRow(
        doc,
        bookingCols,
        [
          'TOTAL',
          `${filteredBookings.length} booking`,
          '',
          '',
          '',
          formatPdfIdr(sumTotal),
          formatPdfIdr(sumPaid),
          formatPdfIdr(sumRemaining),
        ],
        0,
        { isTotalRow: true },
      );
    }
  }
  doc.y += 14;

  // --- Bagian 5: Tabel Rincian per Pembayaran ---
  if (scope.canViewPaymentBreakdown) {
    doc.drawSectionTitle('Rincian per Transaksi Pembayaran', `${payments.length} Transaksi`);
    const payCols: TableColumn[] = [
      { label: 'Waktu Bayar', width: 108 },
      { label: 'Kode', width: 60 },
      { label: 'Pelanggan', width: 132 },
      { label: 'Jenis', width: 98 },
      { label: 'Metode / Kanal', width: 132 },
      { label: 'Status', width: 68 },
      { label: 'Penerima', width: 88 },
      { label: 'Nominal', width: 84, align: 'right' },
    ];
    drawTableHeader(doc, payCols);

    if (payments.length === 0) {
      drawTableRow(
        doc,
        [{ label: 'Keterangan', width: CONTENT_W }],
        [`Belum ada transaksi pembayaran pada periode ${period.label}.`],
        0,
      );
    } else {
      payments.forEach((p, idx) => {
        drawTableRow(
          doc,
          payCols,
          [
            p.paidAt ? formatJakartaDateTime(p.paidAt) : '-',
            p.bookingCode,
            p.customerName,
            getPaymentTypeLabel(p.type),
            describePaymentChannel(p),
            getPaymentRecordStatusMeta(p.status).label,
            p.receivedByName ?? '-',
            formatPdfIdr(p.amount),
          ],
          idx,
          { colFonts: ['F1', 'F3', 'F1', 'F1', 'F1', 'F1', 'F1', 'F2'] },
        );
      });

      const paidTotal = payments
        .filter((p) => p.status === 'PAID')
        .reduce((s, p) => s + p.amount, 0);
      drawTableRow(
        doc,
        payCols,
        ['TOTAL LUNAS', `${payments.length} trx`, '', '', '', '', '', formatPdfIdr(paidTotal)],
        0,
        { isTotalRow: true },
      );
    }
  }

  const pageStreams = doc.buildPageStreams(
    `SOB.7 Mini Soccer | Laporan ${period.label} | Dicetak: ${printedAt}`,
  );
  return serializePdfFromStreams(pageStreams);
}
