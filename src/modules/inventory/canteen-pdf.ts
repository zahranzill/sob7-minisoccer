import { formatIdr, formatJakartaDate, formatJakartaDateTime } from '@/lib/format';
import {
  CONTENT_W,
  MARGIN_X,
  PdfDocCanvas,
  drawHeaderBanner,
  drawKpiCardsRow,
  drawTableHeader,
  drawTableRow,
  serializePdfFromStreams,
  type KpiCardSpec,
  type TableColumn,
} from '@/lib/pdf-canvas';
import type { CanteenInventoryOverview, CanteenItemRecord } from './service';

function getItemStockStatusText(item: CanteenItemRecord): { text: string; color: string } {
  const effectiveStock = item.closingStock ?? item.currentStock;
  if (!item.isActive) {
    return { text: 'Nonaktif', color: '#64748b' };
  }
  if (effectiveStock === 0) {
    return { text: 'Habis', color: '#be123c' };
  }
  if (effectiveStock <= item.minStock) {
    return { text: `Menipis (<= ${item.minStock})`, color: '#b45309' };
  }
  return { text: 'Aman', color: '#047857' };
}

/**
 * Menghasilkan file PDF (.pdf) A4 Landscape untuk laporan penjualan / mutasi keluar
 * dan posisi stok harian pengelolaan kantin SOB.7 Mini Soccer.
 */
export function buildCanteenSalesReportPdf(
  overview: CanteenInventoryOverview,
  options?: {
    exportedByRole?: 'admin' | 'owner';
    now?: Date;
  },
): Buffer {
  const isOwner = options?.exportedByRole === 'owner';
  const roleLabel = isOwner ? 'Pemilik (Owner)' : 'Admin / Kasir';
  const now = options?.now ?? new Date();
  const printedAt = formatJakartaDateTime(now.toISOString());

  const fromDate = overview.fromDate ?? overview.selectedDate ?? overview.todayDate ?? '';
  const toDate = overview.toDate ?? overview.selectedDate ?? fromDate;
  const isSingleDay = !fromDate || fromDate === toDate;
  const periodLabel = isSingleDay ? (fromDate || 'Hari Ini') : `${fromDate} s.d. ${toDate}`;
  const docTitle = 'LAPORAN PENJUALAN & STOK KANTIN';

  const doc = new PdfDocCanvas(periodLabel, docTitle);

  drawHeaderBanner(doc, {
    eyebrow: 'SOB.7 MINI SOCCER - PENGELOLAAN KANTIN HARIAN',
    title: docTitle,
    subtitle: `Periode: ${periodLabel}  |  Peran: ${roleLabel}  |  Dicetak: ${printedAt}`,
    badgeText: isSingleDay ? `Harian (${fromDate || '-'})` : 'Rekap Periode',
    badgeColor: '#1d4ed8',
    accentColor: isOwner ? '#b45309' : '#1d4ed8',
  });

  const soldItemsCount = overview.items.filter((i) => (i.dayOut ?? 0) > 0).length;
  const sales = overview.sales ?? [];
  const totalRevenue =
    overview.summary.todayRevenue ?? sales.reduce((sum, sale) => sum + sale.totalAmount, 0);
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
  const kpiCards: KpiCardSpec[] = [
    {
      title: `OMZET KANTIN (${transactionsCount} STRUK)`,
      value: formatIdr(totalRevenue),
      detail: `Tunai: ${formatIdr(cashRevenue)} | Transfer: ${formatIdr(transferRevenue)} | QRIS: ${formatIdr(qrisRevenue)}`,
      accent: '#059669',
    },
    {
      title: 'TERJUAL / KELUAR PERIODE',
      value: `${overview.summary.todayOutCount} unit`,
      detail: `${soldItemsCount} jenis produk terjual / keluar`,
      accent: '#e11d48',
    },
    {
      title: 'STOK AWAL PERIODE',
      value: `${overview.summary.openingUnits ?? 0} unit`,
      detail: `+${overview.summary.todayInCount} unit barang masuk`,
      accent: '#0284c7',
    },
    {
      title: 'STOK AKHIR PERIODE',
      value: `${overview.summary.closingUnits ?? overview.summary.totalUnits} unit`,
      detail: `${overview.summary.outOfStockCount} habis | ${overview.summary.lowStockCount} menipis`,
      accent: '#1d4ed8',
    },
  ];
  drawKpiCardsRow(doc, kpiCards);

  // Bagian 1: Ringkasan Penjualan & Stok per Produk
  doc.drawSectionTitle(
    'Rekap Penjualan & Posisi Stok per Produk',
    `${overview.items.length} item (${overview.summary.activeItems} aktif)`,
  );

  const productCols: TableColumn[] = [
    { label: 'Nama Barang', width: 155 },
    { label: 'Kategori', width: 75 },
    { label: 'Harga', width: 70, align: 'right' },
    { label: 'Awal', width: 55, align: 'right' },
    { label: 'Masuk (+)', width: 65, align: 'right' },
    { label: 'Keluar (-)', width: 70, align: 'right' },
    { label: 'Akhir', width: 55, align: 'right' },
    { label: 'Est. Nilai Keluar', width: 105, align: 'right' },
    { label: 'Status Stok', width: 120 },
  ];
  drawTableHeader(doc, productCols);

  if (overview.items.length === 0) {
    doc.drawRect(MARGIN_X, doc.y, CONTENT_W, 24, '#f8fafc', '#e2e8f0', 0.5);
    doc.drawText(
      'Belum ada barang kantin yang terdaftar.',
      MARGIN_X + 10,
      doc.y + 15,
      8.5,
      'F1',
      '#64748b',
    );
    doc.y += 32;
  } else {
    let totalOpening = 0;
    let totalIn = 0;
    let totalOut = 0;
    let totalClosing = 0;
    let totalEstimatedOutValue = 0;

    overview.items.forEach((item, idx) => {
      const opening = item.openingStock ?? item.currentStock;
      const dayIn = item.dayIn ?? 0;
      const dayOut = item.dayOut ?? 0;
      const closing = item.closingStock ?? item.currentStock;
      const unitPrice = item.unitPrice ?? 0;
      const outValue = dayOut * unitPrice;
      totalOpening += opening;
      totalIn += dayIn;
      totalOut += dayOut;
      totalClosing += closing;
      totalEstimatedOutValue += outValue;

      const statusMeta = getItemStockStatusText(item);
      drawTableRow(
        doc,
        productCols,
        [
          `${item.name} (${item.unit})`,
          item.category,
          unitPrice > 0 ? formatIdr(unitPrice) : '-',
          String(opening),
          dayIn > 0 ? `+${dayIn}` : '0',
          dayOut > 0 ? `-${dayOut}` : '0',
          String(closing),
          outValue > 0 ? formatIdr(outValue) : '-',
          statusMeta.text,
        ],
        idx,
        {
          colFonts: ['F2', 'F1', 'F1', 'F1', 'F2', 'F2', 'F2', 'F2', 'F2'],
          colColors: [
            '#0f172a',
            '#475569',
            '#334155',
            '#334155',
            dayIn > 0 ? '#047857' : '#64748b',
            dayOut > 0 ? '#be123c' : '#64748b',
            '#0f172a',
            outValue > 0 ? '#047857' : '#64748b',
            statusMeta.color,
          ],
        },
      );
    });

    drawTableRow(
      doc,
      productCols,
      [
        'TOTAL KESELURUHAN',
        '-',
        '-',
        String(totalOpening),
        totalIn > 0 ? `+${totalIn}` : '0',
        totalOut > 0 ? `-${totalOut}` : '0',
        String(totalClosing),
        formatIdr(totalEstimatedOutValue),
        `${overview.summary.activeItems} aktif`,
      ],
      overview.items.length,
      { isTotalRow: true },
    );
    doc.y += 14;
  }

  // Bagian 2: Rekap 7 Hari Terakhir (jika tersedia)
  const dailyRecap = overview.dailyRecap ?? [];
  if (dailyRecap.length > 0) {
    doc.drawSectionTitle(
      'Rekap Harian Stok & Penjualan Kantin (7 Hari Terakhir)',
      `Berakhir ${toDate}`,
    );

    const recapCols: TableColumn[] = [
      { label: 'Tanggal', width: 120 },
      { label: 'Stok Awal', width: 95, align: 'right' },
      { label: 'Masuk (+)', width: 95, align: 'right' },
      { label: 'Terjual / Keluar (-)', width: 115, align: 'right' },
      { label: 'Stok Akhir', width: 95, align: 'right' },
      { label: 'Jenis Terjual', width: 125, align: 'right' },
      { label: 'Jumlah Mutasi', width: 125, align: 'right' },
    ];
    drawTableHeader(doc, recapCols);

    dailyRecap.forEach((row, idx) => {
      const dateLabel = `${row.date} (${formatJakartaDate(`${row.date}T12:00:00+07:00`).split(',')[0]})`;
      drawTableRow(
        doc,
        recapCols,
        [
          dateLabel,
          String(row.openingUnits),
          row.inUnits > 0 ? `+${row.inUnits}` : '0',
          row.outUnits > 0 ? `-${row.outUnits}` : '0',
          String(row.closingUnits),
          `${row.soldItemsCount} item`,
          `${row.movementCount} mutasi`,
        ],
        idx,
        {
          colFonts: ['F2', 'F1', 'F2', 'F2', 'F2', 'F1', 'F1'],
          colColors: [
            row.date === toDate ? '#1d4ed8' : '#0f172a',
            '#334155',
            row.inUnits > 0 ? '#047857' : '#64748b',
            row.outUnits > 0 ? '#be123c' : '#64748b',
            '#0f172a',
            '#334155',
            '#475569',
          ],
        },
      );
    });
    doc.y += 14;
  }

  // Bagian 2B: Riwayat Transaksi Pembayaran Kasir Kantin (jika tersedia)
  if (sales.length > 0) {
    doc.drawSectionTitle(
      'Transaksi Pembayaran Kasir Kantin',
      `${sales.length} struk · Tunai ${formatIdr(cashRevenue)} | Transfer ${formatIdr(transferRevenue)} | QRIS ${formatIdr(qrisRevenue)}`,
    );

    const saleCols: TableColumn[] = [
      { label: 'Kode Struk', width: 85 },
      { label: 'Waktu', width: 115 },
      { label: 'Nama Pelanggan', width: 140 },
      { label: 'Rincian Produk', width: 195 },
      { label: 'Metode', width: 65 },
      { label: 'Total', width: 90, align: 'right' },
      { label: 'Kasir', width: 80 },
    ];
    drawTableHeader(doc, saleCols);

    sales.forEach((sale, idx) => {
      const itemsText = sale.items.map((l) => `${l.itemName} x${l.quantity}`).join(', ') || '-';
      const methodLabel =
        sale.paymentMethod === 'cash'
          ? 'Tunai'
          : sale.paymentMethod === 'qris'
            ? 'QRIS'
            : 'Transfer';

      drawTableRow(
        doc,
        saleCols,
        [
          sale.receiptCode,
          `${sale.saleDate} | ${formatJakartaDateTime(sale.createdAt).split(' ').slice(-2).join(' ')}`,
          sale.customerName,
          itemsText,
          methodLabel,
          formatIdr(sale.totalAmount),
          sale.cashierName ?? 'Admin',
        ],
        idx,
        {
          colFonts: ['F2', 'F1', 'F2', 'F1', 'F1', 'F2', 'F1'],
          colColors: [
            '#1d4ed8',
            '#475569',
            '#0f172a',
            '#334155',
            '#475569',
            '#047857',
            '#475569',
          ],
        },
      );
    });

    drawTableRow(
      doc,
      saleCols,
      [
        'TOTAL OMZET',
        '-',
        `${sales.length} pelanggan`,
        '-',
        '-',
        formatIdr(totalRevenue),
        '-',
      ],
      sales.length,
      { isTotalRow: true },
    );
    doc.y += 14;
  }

  // Bagian 3: Log Rincian Mutasi / Transaksi Penjualan pada Periode
  doc.drawSectionTitle(
    'Rincian Mutasi & Penjualan Kantin',
    `${overview.movements.length} transaksi tercatat`,
  );

  const movCols: TableColumn[] = [
    { label: 'Waktu / Tgl Stok', width: 135 },
    { label: 'Nama Barang', width: 140 },
    { label: 'Jenis', width: 85 },
    { label: 'Jumlah', width: 70, align: 'right' },
    { label: 'Perubahan', width: 95 },
    { label: 'Keterangan / Alasan', width: 165 },
    { label: 'Petugas', width: 80 },
  ];
  drawTableHeader(doc, movCols);

  if (overview.movements.length === 0) {
    doc.drawRect(MARGIN_X, doc.y, CONTENT_W, 24, '#f8fafc', '#e2e8f0', 0.5);
    doc.drawText(
      'Tidak ada mutasi barang masuk atau penjualan pada periode yang dipilih.',
      MARGIN_X + 10,
      doc.y + 15,
      8.5,
      'F1',
      '#64748b',
    );
    doc.y += 28;
  } else {
    overview.movements.forEach((mov, idx) => {
      const noteText = [mov.reason, mov.notes].filter(Boolean).join(' - ') || '-';
      const timeLabel = mov.stockDate
        ? `${mov.stockDate} | ${formatJakartaDateTime(mov.createdAt).split(' ').slice(-2).join(' ')}`
        : formatJakartaDateTime(mov.createdAt);

      drawTableRow(
        doc,
        movCols,
        [
          timeLabel,
          mov.itemName,
          mov.movementType === 'IN' ? 'Barang Masuk' : 'Terjual/Keluar',
          `${mov.movementType === 'IN' ? '+' : '-'}${mov.quantity} ${mov.itemUnit}`,
          `${mov.stockBefore} -> ${mov.stockAfter}`,
          noteText,
          mov.createdByName ?? 'Admin',
        ],
        idx,
        {
          colFonts: ['F1', 'F2', 'F2', 'F3', 'F1', 'F1', 'F1'],
          colColors: [
            '#475569',
            '#0f172a',
            mov.movementType === 'IN' ? '#047857' : '#be123c',
            mov.movementType === 'IN' ? '#047857' : '#be123c',
            '#334155',
            '#475569',
            '#475569',
          ],
        },
      );
    });
  }

  const streams = doc.buildPageStreams(
    `SOB.7 Mini Soccer - Laporan Penjualan & Stok Kantin (${periodLabel})`,
  );
  return serializePdfFromStreams(streams);
}
