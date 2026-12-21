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
  if (p.provider === 'manual_qris') return 'QRIS (Konfirmasi Admin)';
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
  const { period, scope, metrics, dailySeries, payments, canteen } = report;
  const filteredBookings = filterReportBookings(report.bookings, bookingFilter);
  const dpOther = metrics.dpOtherPeriodReceived ?? 0;
  const canteenRevenue = canteen?.summary.totalRevenue ?? 0;
  const combinedRevenue = metrics.totalRevenue + canteenRevenue;

  // --- Banner Header Halaman 1 ---
  drawHeaderBanner(doc, {
    title: reportTitle,
    subtitle: `Periode: ${period.fromDate} s.d. ${period.toDate} (${period.label})  |  Peran: ${roleLabel}  |  Dicetak: ${printedAt}`,
    badgeText:
      bookingFilter !== 'all' ? `Filter: ${REPORT_BOOKING_FILTER_LABELS[bookingFilter]}` : null,
  });

  // --- Bagian 1: Ringkasan Indikator Utama ---
  doc.drawSectionTitle('Ringkasan Indikator Utama', `Periode ${period.label}`);

  const scheduledDp =
    metrics.scheduledDpTotal ??
    report.bookings.reduce(
      (s, b) => s + (b.dpAmount ?? (b.paymentStatus === 'PARTIAL' ? b.paidAmount : 0)),
      0,
    );
  const scheduledSettlement =
    metrics.scheduledSettlementTotal ??
    report.bookings.reduce((s, b) => {
      const d = b.dpAmount ?? (b.paymentStatus === 'PARTIAL' ? b.paidAmount : 0);
      return (
        s +
        (b.settlementAmount ?? (b.paymentStatus === 'PAID' ? Math.max(0, b.paidAmount - d) : 0))
      );
    }, 0);

  const kpiCards: KpiCardSpec[] = [
    {
      title: 'BOOKING & TOTAL JAM MAIN',
      value: `${metrics.bookedHours} Jam (${metrics.totalBookings} Booking)`,
      detail: `Check-in: ${metrics.checkedInBookings} | Selesai: ${metrics.completedBookings} | Konfirmasi: ${metrics.confirmedBookings}`,
      accent: '#2563eb',
    },
  ];

  if (scope.canViewFinancialSummary) {
    kpiCards.push(
      {
        title: 'PENDAPATAN BOOKING DITERIMA',
        value: formatPdfIdr(metrics.totalRevenue),
        detail: `Transfer: ${formatPdfIdr(metrics.transferReceived ?? metrics.onlineReceived)} | QRIS: ${formatPdfIdr(metrics.qrisReceived ?? 0)} | Tunai: ${formatPdfIdr(metrics.cashReceived)}`,
        accent: '#059669',
      },
      {
        title: 'DP & PELUNASAN MAIN PERIODE INI',
        value: formatPdfIdr(scheduledDp + scheduledSettlement),
        detail: `DP Main: ${formatPdfIdr(scheduledDp)} | Pelunasan Main: ${formatPdfIdr(scheduledSettlement)} | Sisa: ${formatPdfIdr(metrics.remainingReceivable)}`,
        accent: '#d97706',
      },
      {
        title: 'TOTAL GABUNGAN (BOOKING + KANTIN)',
        value: formatPdfIdr(combinedRevenue),
        detail: `Booking: ${formatPdfIdr(metrics.totalRevenue)} | Kantin: ${formatPdfIdr(canteenRevenue)}${dpOther > 0 ? ` | DP Hari Lain (Dipisah): ${formatPdfIdr(dpOther)}` : ''}`,
        accent: '#0284c7',
      },
    );
  }

  drawKpiCardsRow(doc, kpiCards);

  // --- Bagian 2: Komposisi Sumber & Status ---
  if (scope.canViewFinancialSummary && scope.canViewPaymentBreakdown) {
    doc.drawSectionTitle('Komposisi Sumber & Status');

    const onlineBookings = report.bookings.filter((b) => b.source === 'online');
    const walkinBookings = report.bookings.filter((b) => b.source !== 'online');
    const onlineBookingSum = onlineBookings.reduce((s, b) => s + b.totalAmount, 0);
    const walkinBookingSum = walkinBookings.reduce((s, b) => s + b.totalAmount, 0);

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
        'Status Pemesanan',
        `Selesai: ${metrics.completedBookings}  |  Check-in: ${metrics.checkedInBookings}  |  Terkonfirmasi: ${metrics.confirmedBookings}  |  Pending: ${metrics.pendingPaymentBookings}  |  Tidak Hadir: ${metrics.noShowBookings}`,
        `Nilai Aktif: ${formatPdfIdr(metrics.totalBookingValue)}`,
      ],
      1,
    );
    drawTableRow(
      doc,
      mixCols,
      [
        'Proporsi DP & Pelunasan',
        `DP Main Periode Ini: ${formatPdfIdr(scheduledDp)}  |  Pelunasan Main: ${formatPdfIdr(scheduledSettlement)}  |  DP Jadwal Lain (Dipisah): ${formatPdfIdr(dpOther)}`,
        `Sisa: ${formatPdfIdr(metrics.remainingReceivable)}`,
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
          { label: 'Booking', width: 60, align: 'right' },
          { label: 'DP Aktif', width: 100, align: 'right' },
          { label: 'Pelunasan', width: 100, align: 'right' },
          { label: 'Transfer', width: 100, align: 'right' },
          { label: 'QRIS', width: 100, align: 'right' },
          { label: 'Tunai', width: 100, align: 'right' },
          { label: 'Pendapatan Total', width: 110, align: 'right' },
        ]
      : [
          { label: 'Tanggal', width: 385 },
          { label: 'Booking', width: 385, align: 'right' },
        ];

    drawTableHeader(doc, dailyCols);
    dailySeries.forEach((point, idx) => {
      const pointQris = point.qrisAmount ?? 0;
      const pointTransfer = point.transferAmount ?? Math.max(0, point.onlineAmount - pointQris);
      const row = scope.canViewFinancialSummary
        ? [
            point.date,
            String(point.bookingCount),
            formatPdfIdr(point.dpAmount),
            formatPdfIdr(point.settlementAmount),
            formatPdfIdr(pointTransfer),
            formatPdfIdr(pointQris),
            formatPdfIdr(point.cashAmount),
            formatPdfIdr(point.revenue),
          ]
        : [point.date, String(point.bookingCount)];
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
        { label: 'Kode', width: 52 },
        { label: 'Jadwal Main (WIB)', width: 122 },
        { label: 'Pelanggan', width: 112 },
        { label: 'Status', width: 96 },
        { label: 'Pelunasan', width: 68 },
        { label: 'DP Masuk', width: 80, align: 'right' },
        { label: 'Pelunasan', width: 80, align: 'right' },
        { label: 'Total Masuk', width: 82, align: 'right' },
        { label: 'Sisa', width: 78, align: 'right' },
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
      const settlementLabel = b.settlementPaymentLabel ?? 'Belum Lunas';
      const rowDp = b.dpAmount ?? (b.paymentStatus === 'PARTIAL' ? b.paidAmount : 0);
      const rowSettlement =
        b.settlementAmount ?? (b.paymentStatus === 'PAID' ? Math.max(0, b.paidAmount - rowDp) : 0);

      const vals = scope.canViewFinancialSummary
        ? [
            b.code,
            scheduleLabel,
            customerLabel,
            statusCombined,
            settlementLabel,
            formatPdfIdr(rowDp),
            formatPdfIdr(rowSettlement),
            formatPdfIdr(b.paidAmount),
            formatPdfIdr(b.remainingAmount),
          ]
        : [b.code, scheduleLabel, customerLabel, sourceLabel, statusCombined];

      drawTableRow(doc, bookingCols, vals, idx, {
        colFonts: scope.canViewFinancialSummary
          ? ['F3', 'F1', 'F1', 'F1', 'F2', 'F1', 'F1', 'F2', 'F2']
          : ['F3', 'F1', 'F1', 'F1', 'F1'],
      });
    });

    if (scope.canViewFinancialSummary) {
      const sumHours = Number(filteredBookings.reduce((s, b) => s + b.hours, 0).toFixed(1));
      const sumDp = filteredBookings.reduce(
        (s, b) => s + (b.dpAmount ?? (b.paymentStatus === 'PARTIAL' ? b.paidAmount : 0)),
        0,
      );
      const sumSettlement = filteredBookings.reduce((s, b) => {
        const d = b.dpAmount ?? (b.paymentStatus === 'PARTIAL' ? b.paidAmount : 0);
        return s + (b.settlementAmount ?? (b.paymentStatus === 'PAID' ? Math.max(0, b.paidAmount - d) : 0));
      }, 0);
      const sumPaid = filteredBookings.reduce((s, b) => s + b.paidAmount, 0);
      const sumRemaining = filteredBookings.reduce((s, b) => s + b.remainingAmount, 0);
      drawTableRow(
        doc,
        bookingCols,
        [
          'TOTAL',
          `${filteredBookings.length} booking (${sumHours} jam)`,
          '',
          '',
          '',
          formatPdfIdr(sumDp),
          formatPdfIdr(sumSettlement),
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

  if (canteen && (canteen.sales.length > 0 || canteen.summary.totalRevenue > 0)) {
    doc.y += 14;
    doc.drawSectionTitle(
      'Laporan Pengelolaan Kantin',
      `${canteen.summary.transactionsCount} trx | Tunai: ${formatPdfIdr(canteen.summary.cashRevenue)} | Transfer: ${formatPdfIdr(canteen.summary.transferRevenue)} | QRIS: ${formatPdfIdr(canteen.summary.qrisRevenue)}`,
    );
    const canteenCols: TableColumn[] = [
      { label: 'Kode Struk', width: 90 },
      { label: 'Tanggal', width: 80 },
      { label: 'Pelanggan', width: 135 },
      { label: 'Rincian Produk', width: 245 },
      { label: 'Metode', width: 65 },
      { label: 'Total', width: 85, align: 'right' },
      { label: 'Kasir', width: 70 },
    ];
    drawTableHeader(doc, canteenCols);
    canteen.sales.forEach((sale, idx) => {
      const methodLabel =
        sale.paymentMethod === 'cash'
          ? 'Tunai'
          : sale.paymentMethod === 'qris'
            ? 'QRIS'
            : 'Transfer';
      drawTableRow(
        doc,
        canteenCols,
        [
          sale.receiptCode,
          sale.saleDate,
          sale.customerName,
          sale.itemsSummary,
          methodLabel,
          formatPdfIdr(sale.totalAmount),
          sale.cashierName ?? 'Admin',
        ],
        idx,
      );
    });
    drawTableRow(
      doc,
      canteenCols,
      [
        'TOTAL KANTIN',
        `${canteen.summary.transactionsCount} trx`,
        '',
        `Gabungan Booking+Kantin: ${formatPdfIdr(combinedRevenue)}`,
        '',
        formatPdfIdr(canteen.summary.totalRevenue),
        '',
      ],
      0,
      { isTotalRow: true },
    );
  }

  const pageStreams = doc.buildPageStreams(
    `SOB.7 Mini Soccer | Laporan ${period.label} | Dicetak: ${printedAt}`,
  );
  return serializePdfFromStreams(pageStreams);
}
