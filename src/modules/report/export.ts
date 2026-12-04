import { deflateRawSync } from 'node:zlib';
import { formatJakartaDateTime, formatJakartaSchedule } from '@/lib/format';
import type { OperationalReportData } from './service';

export { buildReportPdf } from './pdf-export';

function escapeCsvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  // Cegah formula injection saat dibuka di Excel
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function toCsvLines(rows: Array<Array<string | number | null | undefined>>): string {
  return rows.map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
}

export function buildReportCsv(report: OperationalReportData): string {
  const { period, metrics, bookings, payments } = report;

  const summaryRows: Array<Array<string | number>> = [
    ['Laporan Operasional & Keuangan SOB.7 Mini Soccer'],
    ['Periode', period.label],
    ['Dari Tanggal', period.fromDate],
    ['Sampai Tanggal', period.toDate],
    [],
    ['RINGKASAN'],
    ['Total Booking', metrics.totalBookings],
    ['Booking Aktif/Valid', metrics.activeBookings],
    ['Booking Terkonfirmasi', metrics.confirmedBookings],
    ['Booking Sudah Check-in', metrics.checkedInBookings],
    ['Booking Selesai', metrics.completedBookings],
    ['Booking Menunggu Bayar', metrics.pendingPaymentBookings],
    ['Jam Terisi', metrics.bookedHours],
    ['Kapasitas Jam Operasional', metrics.availableOperatingHours],
    ['Okupansi (%)', metrics.occupancyPercent],
    ['Total Pendapatan Diterima (Rp)', metrics.totalRevenue],
    ['DP Diterima (Rp)', metrics.dpReceived],
    ['Pelunasan Diterima (Rp)', metrics.settlementReceived],
    ['Pembayaran Online (Rp)', metrics.onlineReceived],
    ['Pembayaran Tunai (Rp)', metrics.cashReceived],
    ['Sisa Tagihan Belum Lunas (Rp)', metrics.remainingReceivable],
    [],
    ['RINCIAN PER BOOKING'],
    [
      'Kode Booking',
      'Jadwal',
      'Pelanggan',
      'Nomor HP',
      'Wasit',
      'Sumber',
      'Status Booking',
      'Status Bayar',
      'Durasi (Jam)',
      'Total (Rp)',
      'Dibayar (Rp)',
      'Sisa Tagihan (Rp)',
    ],
  ];

  for (const b of bookings) {
    summaryRows.push([
      b.code,
      formatJakartaSchedule(b.startAt, b.endAt),
      b.customerName,
      b.customerPhone,
      b.refereeName ?? '-',
      b.source,
      b.status,
      b.paymentStatus,
      b.hours,
      b.totalAmount,
      b.paidAmount,
      b.remainingAmount,
    ]);
  }

  if (report.referees && report.referees.length > 0) {
    summaryRows.push([]);
    summaryRows.push(['JAM KERJA WASIT']);
    summaryRows.push(['Nama Wasit', 'Jumlah Pertandingan', 'Total Jam Kerja (Jam)']);
    for (const ref of report.referees) {
      summaryRows.push([ref.refereeName, ref.matches, ref.hours]);
    }
  }

  summaryRows.push([]);
  summaryRows.push(['RINCIAN PER PEMBAYARAN']);
  summaryRows.push([
    'Waktu Bayar',
    'Kode Booking',
    'Pelanggan',
    'Jenis',
    'Metode',
    'Provider',
    'Status',
    'Nominal (Rp)',
    'Penerima (Tunai)',
  ]);

  for (const p of payments) {
    summaryRows.push([
      p.paidAt ? formatJakartaDateTime(p.paidAt) : '-',
      p.bookingCode,
      p.customerName,
      p.type,
      p.method,
      formatReportProviderLabel(p.provider),
      p.status,
      p.amount,
      p.receivedByName ?? '-',
    ]);
  }

  // UTF-8 BOM agar Excel Windows membaca karakter & simbol dengan tepat
  return `\uFEFF${toCsvLines(summaryRows)}\r\n`;
}

// =====================================================================
// Generator OpenXML (.xlsx) murni tanpa dependency eksternal
// =====================================================================

function formatReportProviderLabel(provider: string | null): string {
  if (provider === 'manual_transfer') return 'Transfer Bank (Owner)';
  if (provider === 'manual_transfer_kasir') return 'Transfer Bank (Kasir)';
  if (provider === 'qris_kasir') return 'QRIS (Kasir)';
  return provider ?? '-';
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC_TABLE[(c ^ buf[i]!) & 0xff]! ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

interface ZipEntryInput {
  name: string;
  content: Buffer;
}

function buildZipBuffer(entries: ZipEntryInput[]): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const uncompressed = entry.content;
    const compressed = deflateRawSync(uncompressed);
    const crc = crc32(uncompressed);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4); // version needed
    localHeader.writeUInt16LE(0, 6); // flags
    localHeader.writeUInt16LE(8, 8); // deflate
    localHeader.writeUInt16LE(0, 10); // mod time
    localHeader.writeUInt16LE(0, 12); // mod date
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(uncompressed.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, compressed);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0, 8);
    centralHeader.writeUInt16LE(8, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(uncompressed.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compressed.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDir, eocd]);
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function columnLetters(colIndex0: number): string {
  let col = colIndex0 + 1;
  let result = '';
  while (col > 0) {
    const rem = (col - 1) % 26;
    result = String.fromCharCode(65 + rem) + result;
    col = Math.floor((col - 1) / 26);
  }
  return result;
}

type CellValue = string | number | null | undefined;

function buildWorksheetXml(rows: CellValue[][]): string {
  const rowXmls: string[] = [];

  for (let rIdx = 0; rIdx < rows.length; rIdx += 1) {
    const row = rows[rIdx]!;
    const cellXmls: string[] = [];
    for (let cIdx = 0; cIdx < row.length; cIdx += 1) {
      const val = row[cIdx];
      if (val === null || val === undefined || val === '') {
        continue;
      }
      const ref = `${columnLetters(cIdx)}${rIdx + 1}`;
      if (typeof val === 'number' && Number.isFinite(val)) {
        cellXmls.push(`<c r="${ref}" t="n"><v>${val}</v></c>`);
      } else {
        const str = String(val);
        cellXmls.push(`<c r="${ref}" t="inlineStr"><is><t>${escapeXml(str)}</t></is></c>`);
      }
    }
    rowXmls.push(`<row r="${rIdx + 1}">${cellXmls.join('')}</row>`);
  }

  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<sheetData>${rowXmls.join('')}</sheetData>` +
    `</worksheet>`
  );
}

export function buildReportXlsx(report: OperationalReportData): Buffer {
  const { period, metrics, bookings, payments } = report;

  const summarySheetRows: CellValue[][] = [
    ['Laporan Operasional & Keuangan SOB.7 Mini Soccer'],
    ['Periode', period.label],
    ['Dari Tanggal', period.fromDate],
    ['Sampai Tanggal', period.toDate],
    [],
    ['Indikator', 'Nilai'],
    ['Total Booking', metrics.totalBookings],
    ['Booking Aktif/Valid', metrics.activeBookings],
    ['Booking Terkonfirmasi (CONFIRMED)', metrics.confirmedBookings],
    ['Booking Sudah Check-in (CHECKED_IN)', metrics.checkedInBookings],
    ['Booking Selesai (COMPLETED)', metrics.completedBookings],
    ['Booking Menunggu Bayar (PENDING_PAYMENT)', metrics.pendingPaymentBookings],
    ['Booking Dibatalkan (CANCELLED)', metrics.cancelledBookings],
    ['Booking Kedaluwarsa (EXPIRED)', metrics.expiredBookings],
    ['Booking Tidak Hadir (NO_SHOW)', metrics.noShowBookings],
    ['Jam Terisi', metrics.bookedHours],
    ['Kapasitas Jam Operasional', metrics.availableOperatingHours],
    ['Okupansi (%)', metrics.occupancyPercent],
    ['Total Nilai Booking Aktif (Rp)', metrics.totalBookingValue],
    ['Total Pendapatan Diterima (Rp)', metrics.totalRevenue],
    ['DP Diterima (Rp)', metrics.dpReceived],
    ['Pelunasan Diterima (Rp)', metrics.settlementReceived],
    ['Pembayaran Online (Rp)', metrics.onlineReceived],
    ['Pembayaran Tunai (Rp)', metrics.cashReceived],
    ['Sisa Tagihan Belum Lunas (Rp)', metrics.remainingReceivable],
    ...(report.referees && report.referees.length > 0
      ? [
          [],
          ['Jam Kerja Wasit (Periode Ini)', 'Total Jam'],
          ...report.referees.map((r) => [`${r.refereeName} (${r.matches} pertandingan)`, r.hours]),
        ]
      : []),
  ];

  const bookingSheetRows: CellValue[][] = [
    [
      'Kode Booking',
      'Jadwal',
      'Pelanggan',
      'Nomor HP',
      'Wasit',
      'Sumber',
      'Status Booking',
      'Status Bayar',
      'Durasi (Jam)',
      'Total (Rp)',
      'Dibayar (Rp)',
      'Sisa Tagihan (Rp)',
    ],
    ...bookings.map((b) => [
      b.code,
      formatJakartaSchedule(b.startAt, b.endAt),
      b.customerName,
      b.customerPhone,
      b.refereeName ?? '-',
      b.source,
      b.status,
      b.paymentStatus,
      b.hours,
      b.totalAmount,
      b.paidAmount,
      b.remainingAmount,
    ]),
  ];

  const paymentSheetRows: CellValue[][] = [
    [
      'Waktu Bayar',
      'Kode Booking',
      'Pelanggan',
      'Jenis',
      'Metode',
      'Provider',
      'Status',
      'Nominal (Rp)',
      'Penerima (Tunai)',
    ],
    ...payments.map((p) => [
      p.paidAt ? formatJakartaDateTime(p.paidAt) : '-',
      p.bookingCode,
      p.customerName,
      p.type,
      p.method,
      formatReportProviderLabel(p.provider),
      p.status,
      p.amount,
      p.receivedByName ?? '-',
    ]),
  ];

  const contentTypesXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
    `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
    `<Default Extension="xml" ContentType="application/xml"/>` +
    `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
    `<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>` +
    `<Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>` +
    `<Override PartName="/xl/worksheets/sheet3.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>` +
    `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>` +
    `</Types>`;

  const rootRelsXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>` +
    `</Relationships>`;

  const workbookXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
    `<sheets>` +
    `<sheet name="Ringkasan" sheetId="1" r:id="rId1"/>` +
    `<sheet name="Rincian Booking" sheetId="2" r:id="rId2"/>` +
    `<sheet name="Rincian Pembayaran" sheetId="3" r:id="rId3"/>` +
    `</sheets>` +
    `</workbook>`;

  const workbookRelsXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>` +
    `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>` +
    `<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet3.xml"/>` +
    `<Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
    `</Relationships>`;

  const stylesXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts>` +
    `<fills count="1"><fill><patternFill patternType="none"/></fill></fills>` +
    `<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>` +
    `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
    `<cellXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs>` +
    `</styleSheet>`;

  return buildZipBuffer([
    { name: '[Content_Types].xml', content: Buffer.from(contentTypesXml, 'utf8') },
    { name: '_rels/.rels', content: Buffer.from(rootRelsXml, 'utf8') },
    { name: 'xl/workbook.xml', content: Buffer.from(workbookXml, 'utf8') },
    { name: 'xl/_rels/workbook.xml.rels', content: Buffer.from(workbookRelsXml, 'utf8') },
    { name: 'xl/styles.xml', content: Buffer.from(stylesXml, 'utf8') },
    {
      name: 'xl/worksheets/sheet1.xml',
      content: Buffer.from(buildWorksheetXml(summarySheetRows), 'utf8'),
    },
    {
      name: 'xl/worksheets/sheet2.xml',
      content: Buffer.from(buildWorksheetXml(bookingSheetRows), 'utf8'),
    },
    {
      name: 'xl/worksheets/sheet3.xml',
      content: Buffer.from(buildWorksheetXml(paymentSheetRows), 'utf8'),
    },
  ]);
}
