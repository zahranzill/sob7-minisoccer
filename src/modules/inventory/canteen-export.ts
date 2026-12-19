import { formatJakartaDateTime } from '@/lib/format';
import {
  buildCsvDocument,
  buildXlsxWorkbookBuffer,
  type SpreadsheetCellValue,
} from '@/lib/spreadsheet-export';
import type {
  CanteenInventoryOverview,
  CanteenItemRecord,
  CanteenSalePaymentMethod,
} from './service';

function formatPaymentMethodLabel(method: CanteenSalePaymentMethod): string {
  if (method === 'cash') return 'Tunai';
  if (method === 'qris') return 'QRIS';
  return 'Transfer';
}

function getStockStatusLabel(item: CanteenItemRecord): string {
  const effectiveStock = item.closingStock ?? item.currentStock;
  if (!item.isActive) return 'Nonaktif';
  if (effectiveStock === 0) return 'Habis';
  if (effectiveStock <= item.minStock) return 'Menipis';
  return 'Tersedia';
}

function buildCanteenTables(overview: CanteenInventoryOverview) {
  const fromDate = overview.fromDate ?? overview.selectedDate ?? overview.todayDate ?? '';
  const toDate = overview.toDate ?? overview.selectedDate ?? fromDate;
  const periodLabel =
    !fromDate || fromDate === toDate ? fromDate || 'Hari Ini' : `${fromDate} s/d ${toDate}`;

  const sales = overview.sales ?? [];
  const dailyRecap = overview.dailyRecap ?? [];
  const totalRevenue =
    overview.summary.todayRevenue ?? sales.reduce((sum, s) => sum + s.totalAmount, 0);
  const cashRevenue =
    overview.summary.todayCashRevenue ??
    sales.filter((s) => s.paymentMethod === 'cash').reduce((sum, s) => sum + s.totalAmount, 0);
  const transferRevenue =
    overview.summary.todayTransferRevenue ??
    sales.filter((s) => s.paymentMethod === 'transfer').reduce((sum, s) => sum + s.totalAmount, 0);
  const qrisRevenue =
    overview.summary.todayQrisRevenue ??
    sales.filter((s) => s.paymentMethod === 'qris').reduce((sum, s) => sum + s.totalAmount, 0);
  const transactionsCount = overview.summary.todayTransactionsCount ?? sales.length;

  const summaryRows: SpreadsheetCellValue[][] = [
    ['Laporan Pengelolaan Kantin & Kasir SOB.7 Mini Soccer'],
    ['Periode', periodLabel],
    ['Dari Tanggal', fromDate],
    ['Sampai Tanggal', toDate],
    [],
    ['RINGKASAN KANTIN'],
    ['Total Jenis Barang', overview.summary.totalItems],
    ['Barang Aktif', overview.summary.activeItems],
    ['Stok Awal Periode (Unit)', overview.summary.openingUnits ?? overview.summary.totalUnits],
    ['Barang Masuk Periode (Unit)', overview.summary.todayInCount],
    ['Barang Keluar / Terjual Periode (Unit)', overview.summary.todayOutCount],
    ['Stok Akhir Periode (Unit)', overview.summary.closingUnits ?? overview.summary.totalUnits],
    ['Barang Menipis', overview.summary.lowStockCount],
    ['Barang Habis', overview.summary.outOfStockCount],
    ['Jumlah Transaksi Penjualan', transactionsCount],
    ['Total Omzet Kantin (Rp)', totalRevenue],
    ['Omzet Tunai (Rp)', cashRevenue],
    ['Omzet Transfer (Rp)', transferRevenue],
    ['Omzet QRIS (Rp)', qrisRevenue],
  ];

  const productRows: SpreadsheetCellValue[][] = [
    [
      'Nama Barang',
      'Kategori',
      'Satuan',
      'Harga Satuan (Rp)',
      'Stok Awal',
      'Masuk (+)',
      'Keluar / Terjual (-)',
      'Stok Akhir',
      'Batas Min',
      'Est. Nilai Keluar (Rp)',
      'Status Stok',
    ],
    ...overview.items.map((item) => {
      const opening = item.openingStock ?? item.currentStock;
      const inQty = item.dayIn ?? 0;
      const outQty = item.dayOut ?? 0;
      const closing = item.closingStock ?? item.currentStock;
      const unitPrice = item.unitPrice ?? 0;
      return [
        item.name,
        item.category,
        item.unit,
        unitPrice,
        opening,
        inQty,
        outQty,
        closing,
        item.minStock,
        outQty * unitPrice,
        getStockStatusLabel(item),
      ];
    }),
  ];

  const salesRows: SpreadsheetCellValue[][] = [
    [
      'Kode Struk',
      'Tanggal',
      'Waktu Transaksi',
      'Pelanggan',
      'Metode Pembayaran',
      'Rincian Produk',
      'Total (Rp)',
      'Dibayar (Rp)',
      'Kembalian (Rp)',
      'Kasir',
      'Catatan',
    ],
    ...sales.map((sale) => [
      sale.receiptCode,
      sale.saleDate,
      formatJakartaDateTime(sale.createdAt),
      sale.customerName,
      formatPaymentMethodLabel(sale.paymentMethod),
      sale.items.map((i) => `${i.itemName} x${i.quantity}`).join(', '),
      sale.totalAmount,
      sale.paidAmount,
      sale.changeAmount,
      sale.cashierName ?? 'Admin',
      sale.notes ?? '',
    ]),
  ];

  const recapRows: SpreadsheetCellValue[][] = [
    [
      'Tanggal',
      'Stok Awal (Unit)',
      'Masuk (+)',
      'Keluar / Terjual (-)',
      'Stok Akhir (Unit)',
      'Jumlah Mutasi',
      'Jumlah Transaksi',
      'Omzet (Rp)',
    ],
    ...dailyRecap.map((row) => [
      row.date,
      row.openingUnits,
      row.inUnits,
      row.outUnits,
      row.closingUnits,
      row.movementCount,
      row.transactionsCount ?? 0,
      row.revenue ?? 0,
    ]),
  ];

  const movementRows: SpreadsheetCellValue[][] = [
    [
      'Tanggal Stok',
      'Waktu Catat',
      'Nama Barang',
      'Jenis',
      'Jumlah',
      'Satuan',
      'Stok Sebelum',
      'Stok Sesudah',
      'Alasan',
      'Catatan',
      'Petugas',
    ],
    ...overview.movements.map((m) => [
      m.stockDate ?? '',
      formatJakartaDateTime(m.createdAt),
      m.itemName,
      m.movementType === 'IN' ? 'Masuk' : 'Keluar',
      m.quantity,
      m.itemUnit,
      m.stockBefore,
      m.stockAfter,
      m.reason,
      m.notes ?? '',
      m.createdByName ?? 'Admin',
    ]),
  ];

  return { summaryRows, productRows, salesRows, recapRows, movementRows };
}

export function buildCanteenSalesReportCsv(overview: CanteenInventoryOverview): string {
  const { summaryRows, productRows, salesRows, recapRows, movementRows } =
    buildCanteenTables(overview);

  const combined: SpreadsheetCellValue[][] = [
    ...summaryRows,
    [],
    ['REKAP STOK & PENJUALAN PER PRODUK'],
    ...productRows,
    [],
    ['RIWAYAT TRANSAKSI PENJUALAN'],
    ...salesRows,
    [],
    ['REKAP HARIAN KANTIN'],
    ...recapRows,
    [],
    ['RIWAYAT MUTASI STOK'],
    ...movementRows,
  ];

  return buildCsvDocument(combined);
}

export function buildCanteenSalesReportXlsx(overview: CanteenInventoryOverview): Buffer {
  const { summaryRows, productRows, salesRows, recapRows, movementRows } =
    buildCanteenTables(overview);

  return buildXlsxWorkbookBuffer([
    { name: 'Ringkasan', rows: summaryRows },
    { name: 'Stok Produk', rows: productRows },
    { name: 'Transaksi Penjualan', rows: salesRows },
    { name: 'Rekap Harian', rows: recapRows },
    { name: 'Riwayat Mutasi', rows: movementRows },
  ]);
}
