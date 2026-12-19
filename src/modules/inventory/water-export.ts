import { formatJakartaDateTime, formatJakartaSchedule } from '@/lib/format';
import { getBookingStatusMeta } from '@/lib/labels';
import {
  buildCsvDocument,
  buildXlsxWorkbookBuffer,
  type SpreadsheetCellValue,
} from '@/lib/spreadsheet-export';
import type { WaterMovementType, WaterStockOverview } from './service';

function formatMovementLabel(type: WaterMovementType): string {
  if (type === 'IN') return 'Penambahan (+)';
  if (type === 'BOOKING_DEDUCTION') return 'Pemakaian Booking';
  return 'Keluar Manual (-)';
}

function buildWaterStockTables(overview: WaterStockOverview) {
  const fromDate = overview.fromDate ?? overview.selectedDate ?? overview.todayDate ?? '';
  const toDate = overview.toDate ?? overview.selectedDate ?? fromDate;
  const periodLabel =
    !fromDate || fromDate === toDate ? fromDate || 'Hari Ini' : `${fromDate} s/d ${toDate}`;

  const { state, summary, movements, recentBookings } = overview;
  const dailyRecap = overview.dailyRecap ?? [];
  const periodSummary = overview.selectedDaySummary ?? {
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

  const summaryRows: SpreadsheetCellValue[][] = [
    ['Laporan Pengelolaan Stok Air per Dus SOB.7 Mini Soccer'],
    ['Barang', state.itemName],
    ['Periode', periodLabel],
    ['Dari Tanggal', fromDate],
    ['Sampai Tanggal', toDate],
    [],
    ['RINGKASAN STOK AIR PER DUS'],
    ['Stok Awal Periode (Dus)', periodSummary.openingCartons],
    ['Penambahan Stok / Restok (Dus)', periodSummary.inCartons],
    ['Pemakaian Booking (Dus)', periodSummary.bookingDeductedCartons],
    ['Keluar Manual (Dus)', periodSummary.manualOutCartons],
    ['Total Keluar Periode (Dus)', periodSummary.totalOutCartons],
    ['Kekurangan / Shortfall (Dus)', periodSummary.shortfallCartons],
    ['Stok Akhir Periode (Dus)', periodSummary.closingCartons],
    ['Stok Live Saat Ini (Dus)', state.currentCartons],
    ['Batas Minimum Peringatan (Dus)', state.minAlertCartons],
    ['Jumlah Booking Terpotong', periodSummary.bookingsCount],
    ['Pending Alokasi Booking (Jadwal)', summary.pendingAllocationBookingsCount],
    ['Pending Alokasi Booking (Dus)', summary.pendingAllocationCartons],
  ];

  const recapRows: SpreadsheetCellValue[][] = [
    [
      'Tanggal',
      'Stok Awal (Dus)',
      'Masuk (+)',
      'Pemakaian Booking',
      'Keluar Manual',
      'Total Keluar',
      'Kekurangan (Shortfall)',
      'Jumlah Booking',
      'Stok Akhir (Dus)',
    ],
    ...dailyRecap.map((row) => [
      row.date,
      row.openingCartons,
      row.inCartons,
      row.bookingDeductedCartons,
      row.manualOutCartons,
      row.totalOutCartons,
      row.shortfallCartons,
      row.bookingsCount,
      row.closingCartons,
    ]),
  ];

  const bookingRows: SpreadsheetCellValue[][] = [
    [
      'Kode Booking',
      'Pelanggan',
      'Jadwal Main (WIB)',
      'Status Booking',
      'Durasi (Jam)',
      'Jatah Air (Dus)',
      'Status Potong Stok',
      'Aktual Terpotong (Dus)',
      'Kurang (Dus)',
      'Pemicu',
      'Waktu Potong',
    ],
    ...recentBookings.map((b) => [
      b.bookingCode,
      b.customerName,
      b.startAt && b.endAt ? formatJakartaSchedule(b.startAt, b.endAt) : '-',
      getBookingStatusMeta(b.status).label,
      b.bookingHours,
      b.requiredCartons,
      b.deducted ? 'Sudah Terpotong' : 'Menunggu Pelunasan/Check-in',
      b.actualCartons,
      b.shortfallCartons,
      b.triggerEvent ?? '-',
      b.deductedAt ? formatJakartaDateTime(b.deductedAt) : '-',
    ]),
  ];

  const movementRows: SpreadsheetCellValue[][] = [
    [
      'Tanggal Stok',
      'Waktu Catat',
      'Jenis Mutasi',
      'Kode Booking',
      'Durasi (Jam)',
      'Diminta (Dus)',
      'Aktual (Dus)',
      'Kurang (Dus)',
      'Stok Sebelum',
      'Stok Sesudah',
      'Catatan',
      'Petugas',
    ],
    ...movements.map((m) => [
      m.stockDate ?? '',
      formatJakartaDateTime(m.createdAt),
      formatMovementLabel(m.movementType),
      m.bookingCode ?? '-',
      m.bookingHours ?? '',
      m.requestedCartons,
      m.actualCartons,
      m.shortfallCartons,
      m.stockBefore,
      m.stockAfter,
      m.notes ?? '',
      m.createdByName ?? 'Admin',
    ]),
  ];

  return { summaryRows, recapRows, bookingRows, movementRows };
}

export function buildWaterStockReportCsv(overview: WaterStockOverview): string {
  const { summaryRows, recapRows, bookingRows, movementRows } = buildWaterStockTables(overview);

  const combined: SpreadsheetCellValue[][] = [
    ...summaryRows,
    [],
    ['REKAP HARIAN STOK AIR PER DUS'],
    ...recapRows,
    [],
    ['ALOKASI AIR BOOKING'],
    ...bookingRows,
    [],
    ['RIWAYAT MUTASI STOK AIR'],
    ...movementRows,
  ];

  return buildCsvDocument(combined);
}

export function buildWaterStockReportXlsx(overview: WaterStockOverview): Buffer {
  const { summaryRows, recapRows, bookingRows, movementRows } = buildWaterStockTables(overview);

  return buildXlsxWorkbookBuffer([
    { name: 'Ringkasan', rows: summaryRows },
    { name: 'Rekap Harian', rows: recapRows },
    { name: 'Alokasi Booking', rows: bookingRows },
    { name: 'Riwayat Mutasi', rows: movementRows },
  ]);
}
