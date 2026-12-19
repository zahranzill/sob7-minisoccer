import { formatJakartaDateTime, formatJakartaSchedule } from '@/lib/format';
import { getBookingStatusMeta } from '@/lib/labels';
import {
  CONTENT_W,
  PdfDocCanvas,
  drawHeaderBanner,
  drawKpiCardsRow,
  drawTableHeader,
  drawTableRow,
  serializePdfFromStreams,
  type KpiCardSpec,
  type TableColumn,
} from '@/lib/pdf-canvas';
import { getJakartaParts } from '@/modules/booking/pricing';
import type { WaterMovementType, WaterStockOverview } from './service';

function formatMovementLabel(type: WaterMovementType): string {
  if (type === 'IN') return 'Penambahan (+)';
  if (type === 'BOOKING_DEDUCTION') return 'Pemakaian Booking';
  return 'Keluar Manual (-)';
}

function formatCartonDelta(type: WaterMovementType, actualCartons: number): string {
  if (type === 'IN') return `+${actualCartons} dus`;
  return `-${actualCartons} dus`;
}

/**
 * Menghasilkan file PDF (.pdf) A4 Landscape untuk laporan stok air mineral per dus:
 * ringkasan harian, rekap 7 hari terakhir, alokasi booking, dan riwayat mutasi stok air.
 */
export function buildWaterStockReportPdf(
  overview: WaterStockOverview,
  options?: {
    exportedByRole?: 'admin' | 'owner';
    now?: Date;
  },
): Buffer {
  const now = options?.now ?? new Date();
  const isOwner = options?.exportedByRole === 'owner';
  const roleLabel = isOwner ? 'Pemilik (Owner)' : 'Admin / Kasir';
  const printedAt = formatJakartaDateTime(now.toISOString());
  const todayDate = overview.todayDate ?? getJakartaParts(now).localDate;
  const fromDate = overview.fromDate ?? overview.selectedDate ?? todayDate;
  const toDate = overview.toDate ?? overview.selectedDate ?? fromDate;
  const isSingleDay = fromDate === toDate;
  const periodLabel = isSingleDay ? toDate : `${fromDate} s.d. ${toDate}`;
  const docTitle = 'LAPORAN STOK AIR MINERAL PER DUS';

  const doc = new PdfDocCanvas(periodLabel, docTitle);
  const { state, summary, movements, recentBookings } = overview;
  const dailyRecap = overview.dailyRecap ?? [];
  const selectedDay = overview.selectedDaySummary ?? {
    date: toDate,
    openingCartons: state.currentCartons,
    inCartons: summary.totalRestocked,
    bookingDeductedCartons: summary.totalDeductedForBookings,
    manualOutCartons: 0,
    totalOutCartons: summary.totalDeductedForBookings,
    shortfallCartons: summary.totalShortfallCartons,
    closingCartons: state.currentCartons,
    bookingsCount: recentBookings.length,
  };

  drawHeaderBanner(doc, {
    eyebrow: 'SOB.7 MINI SOCCER - INVENTARIS AIR MINERAL PER DUS (1 JAM = 1 DUS)',
    title: docTitle,
    subtitle: `${isSingleDay ? `Tanggal: ${toDate}` : `Periode: ${periodLabel}`}  |  Barang: ${state.itemName}  |  Peran: ${roleLabel}  |  Dicetak: ${printedAt}`,
    badgeText: summary.isLowStock ? 'STOK MENIPIS' : `${selectedDay.closingCartons} DUS TERSEDIA`,
    badgeColor: summary.isLowStock ? '#dc2626' : '#0284c7',
    accentColor: isOwner ? '#b45309' : '#0284c7',
  });

  // Bagian 1: Ringkasan KPI Periode
  doc.drawSectionTitle(
    'Ringkasan Stok Air Mineral per Dus',
    isSingleDay ? `Tanggal ${toDate}` : `Periode ${periodLabel}`,
  );
  const kpiCards: KpiCardSpec[] = [
    {
      title: isSingleDay ? 'STOK AKHIR HARI INI' : 'STOK AKHIR PERIODE',
      value: `${selectedDay.closingCartons} dus`,
      detail: `Stok awal ${selectedDay.openingCartons} dus | Batas min ${state.minAlertCartons} dus`,
      accent: summary.isLowStock ? '#dc2626' : '#0284c7',
    },
    {
      title: 'PENAMBAHAN STOK (IN)',
      value: `+${selectedDay.inCartons} dus`,
      detail: `Restok masuk pada ${periodLabel} (kumulatif: ${summary.totalRestocked} dus)`,
      accent: '#059669',
    },
    {
      title: 'PEMAKAIAN BOOKING',
      value: `${selectedDay.bookingDeductedCartons} dus`,
      detail: `${selectedDay.bookingsCount} booking | Keluar manual: ${selectedDay.manualOutCartons} dus`,
      accent: '#2563eb',
    },
    {
      title: 'KEKURANGAN / PENDING',
      value: `${selectedDay.shortfallCartons} dus`,
      detail: `Pending alokasi: ${summary.pendingAllocationCartons} dus (${summary.pendingAllocationBookingsCount} jadwal)`,
      accent: selectedDay.shortfallCartons > 0 ? '#dc2626' : '#d97706',
    },
  ];
  drawKpiCardsRow(doc, kpiCards);

  // Bagian 2: Rekapitulasi Harian
  doc.drawSectionTitle(
    'Rekapitulasi Harian Stok Air per Dus',
    dailyRecap.length > 0 ? `${dailyRecap.length} Hari` : periodLabel,
  );
  const recapCols: TableColumn[] = [
    { label: 'Tanggal', width: 120 },
    { label: 'Stok Awal', width: 85, align: 'right' },
    { label: 'Masuk (+)', width: 85, align: 'right' },
    { label: 'Pemakaian Booking', width: 115, align: 'right' },
    { label: 'Keluar Manual', width: 100, align: 'right' },
    { label: 'Kurang (Shortfall)', width: 100, align: 'right' },
    { label: 'Jadwal', width: 75, align: 'right' },
    { label: 'Stok Akhir', width: 90, align: 'right' },
  ];
  drawTableHeader(doc, recapCols);

  if (dailyRecap.length === 0) {
    drawTableRow(
      doc,
      [{ label: 'Keterangan', width: CONTENT_W }],
      [`Belum ada rekap harian stok air untuk periode ${periodLabel}.`],
      0,
    );
  } else {
    dailyRecap.forEach((row, idx) => {
      drawTableRow(
        doc,
        recapCols,
        [
          row.date,
          `${row.openingCartons} dus`,
          `+${row.inCartons} dus`,
          `${row.bookingDeductedCartons} dus`,
          `${row.manualOutCartons} dus`,
          `${row.shortfallCartons} dus`,
          `${row.bookingsCount} jadwal`,
          `${row.closingCartons} dus`,
        ],
        idx,
        { colFonts: ['F3', 'F1', 'F1', 'F2', 'F1', 'F1', 'F1', 'F2'] },
      );
    });

    const sumIn = dailyRecap.reduce((s, r) => s + r.inCartons, 0);
    const sumBooking = dailyRecap.reduce((s, r) => s + r.bookingDeductedCartons, 0);
    const sumManual = dailyRecap.reduce((s, r) => s + r.manualOutCartons, 0);
    const sumShortfall = dailyRecap.reduce((s, r) => s + r.shortfallCartons, 0);
    const sumBookingsCount = dailyRecap.reduce((s, r) => s + r.bookingsCount, 0);
    const latestClosing = dailyRecap[0]?.closingCartons ?? selectedDay.closingCartons;

    drawTableRow(
      doc,
      recapCols,
      [
        'TOTAL',
        '-',
        `+${sumIn} dus`,
        `${sumBooking} dus`,
        `${sumManual} dus`,
        `${sumShortfall} dus`,
        `${sumBookingsCount} jadwal`,
        `${latestClosing} dus`,
      ],
      0,
      { isTotalRow: true },
    );
  }
  doc.y += 14;

  // Bagian 3: Alokasi Air Mineral per Booking pada Periode Dipilih
  doc.drawSectionTitle(
    'Alokasi Air Mineral per Booking',
    `${recentBookings.length} Jadwal (${periodLabel})`,
  );
  const bookingCols: TableColumn[] = [
    { label: 'Kode', width: 75 },
    { label: 'Pelanggan / Tim', width: 165 },
    { label: 'Jadwal Main (WIB)', width: 185 },
    { label: 'Status', width: 105 },
    { label: 'Kebutuhan', width: 75, align: 'right' },
    { label: 'Teralokasi', width: 80, align: 'right' },
    { label: 'Keterangan', width: 85, align: 'right' },
  ];
  drawTableHeader(doc, bookingCols);

  if (recentBookings.length === 0) {
    drawTableRow(
      doc,
      [{ label: 'Keterangan', width: CONTENT_W }],
      [`Belum ada booking aktif pada periode ${periodLabel}.`],
      0,
    );
  } else {
    recentBookings.forEach((b, idx) => {
      const allocationStatus = !b.deducted
        ? 'Menunggu'
        : b.shortfallCartons > 0
          ? `Kurang ${b.shortfallCartons}`
          : 'Teralokasi';
      drawTableRow(
        doc,
        bookingCols,
        [
          b.bookingCode,
          b.customerName,
          formatJakartaSchedule(b.startAt, b.endAt),
          getBookingStatusMeta(b.status).label,
          `${b.requiredCartons} dus`,
          `${b.actualCartons} dus`,
          allocationStatus,
        ],
        idx,
        { colFonts: ['F3', 'F2', 'F1', 'F1', 'F1', 'F2', 'F1'] },
      );
    });
  }
  doc.y += 14;

  // Bagian 4: Riwayat Mutasi Stok Air per Dus
  doc.drawSectionTitle(
    'Riwayat Mutasi Stok Air per Dus',
    `${movements.length} Catatan (${periodLabel})`,
  );
  const movementCols: TableColumn[] = [
    { label: 'Waktu (WIB)', width: 125 },
    { label: 'Tipe Mutasi', width: 115 },
    { label: 'Booking / Ref', width: 85 },
    { label: 'Jumlah', width: 75, align: 'right' },
    { label: 'Sebelum -> Sesudah', width: 105, align: 'right' },
    { label: 'Petugas', width: 110 },
    { label: 'Catatan', width: 155 },
  ];
  drawTableHeader(doc, movementCols);

  if (movements.length === 0) {
    drawTableRow(
      doc,
      [{ label: 'Keterangan', width: CONTENT_W }],
      [`Belum ada mutasi stok air yang tercatat pada periode ${periodLabel}.`],
      0,
    );
  } else {
    movements.forEach((mv, idx) => {
      drawTableRow(
        doc,
        movementCols,
        [
          formatJakartaDateTime(mv.createdAt),
          formatMovementLabel(mv.movementType),
          mv.bookingCode ?? '-',
          formatCartonDelta(mv.movementType, mv.actualCartons),
          `${mv.stockBefore} -> ${mv.stockAfter} dus`,
          mv.createdByName ?? 'Sistem',
          mv.notes ?? (mv.shortfallCartons > 0 ? `Kurang ${mv.shortfallCartons} dus` : '-'),
        ],
        idx,
        { colFonts: ['F1', 'F2', 'F3', 'F2', 'F1', 'F1', 'F1'] },
      );
    });
  }

  const pageStreams = doc.buildPageStreams(
    `SOB.7 Mini Soccer | Laporan Stok Air Mineral (${periodLabel}) | Dicetak: ${printedAt}`,
  );
  return serializePdfFromStreams(pageStreams);
}
