import {
  formatIdr,
  formatJakartaDate,
  formatJakartaDateTime,
  formatJakartaTimeRange,
} from '@/lib/format';
import { getBookingSourceLabel, getBookingStatusMeta, getPaymentStatusMeta } from '@/lib/labels';
import type { AdminBookingItem, AdminBookingPaymentRecord } from '@/modules/admin/booking-service';
import type { CanteenSalePaymentMethod, CanteenSaleRecord } from '@/modules/inventory/service';
import type { PaymentRecordItem } from '@/modules/payment/service';

export type ThermalPaperWidth = 58 | 80;
export type ThermalBaudRate = 9600 | 19200 | 38400 | 115200;

export interface ThermalReceiptPaymentLine {
  id: string;
  label: string;
  methodLabel: string;
  amount: number;
  paidAtLabel: string;
  receivedBy?: string | null;
}

export interface ThermalReceiptData {
  venueName: string;
  venueAddress: string;
  venuePhone: string;
  bookingCode: string;
  bookingStatusLabel: string;
  paymentStatusLabel: string;
  isPaidInFull: boolean;
  customerName: string;
  customerPhone: string;
  scheduleDateLabel: string;
  scheduleTimeLabel: string;
  sourceLabel: string;
  totalAmount: number;
  paidAmount: number;
  remainingAmount: number;
  cashierName: string | null;
  printedAtLabel: string;
  paymentLines: ThermalReceiptPaymentLine[];
}

export interface CanteenThermalReceiptLine {
  id: string;
  itemName: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  subtotal: number;
}

export interface CanteenThermalReceiptData {
  venueName: string;
  venueAddress: string;
  venuePhone: string;
  receiptCode: string;
  customerName: string;
  paymentMethodLabel: string;
  saleDateLabel: string;
  cashierName: string | null;
  printedAtLabel: string;
  notes: string | null;
  totalAmount: number;
  paidAmount: number;
  changeAmount: number;
  items: CanteenThermalReceiptLine[];
}

export type ReceiptSourcePayment = Pick<
  AdminBookingPaymentRecord | PaymentRecordItem,
  'id' | 'type' | 'method' | 'provider' | 'amount' | 'status' | 'paidAt' | 'createdAt'
> & {
  receivedByName?: string | null;
};

const STORAGE_KEY_PAPER_MM = 'sob7_thermal_paper_mm';

interface ThermalSerialWritable {
  getWriter(): {
    write(chunk: Uint8Array): Promise<void>;
    releaseLock(): void;
  };
}

export interface ThermalSerialPortLike {
  readable?: unknown;
  writable?: ThermalSerialWritable | null;
  open(options: { baudRate: number }): Promise<void>;
  close?(): Promise<void>;
  getInfo?(): { usbVendorId?: number; usbProductId?: number };
}

interface ThermalUsbEndpointLike {
  endpointNumber: number;
  direction: 'in' | 'out';
  type: string;
}

interface ThermalUsbAlternateLike {
  interfaceClass: number;
  endpoints: ThermalUsbEndpointLike[];
}

interface ThermalUsbInterfaceLike {
  interfaceNumber: number;
  alternate?: ThermalUsbAlternateLike;
  alternates?: ThermalUsbAlternateLike[];
}

export interface ThermalUsbDeviceLike {
  productName?: string;
  manufacturerName?: string;
  opened: boolean;
  configuration?: {
    configurationValue: number;
    interfaces: ThermalUsbInterfaceLike[];
  } | null;
  open(): Promise<void>;
  selectConfiguration(configurationValue: number): Promise<void>;
  claimInterface(interfaceNumber: number): Promise<void>;
  transferOut(
    endpointNumber: number,
    data: BufferSource,
  ): Promise<{ status: string; bytesWritten: number }>;
  close?(): Promise<void>;
}

interface NavigatorWithThermalApis {
  serial?: {
    requestPort(options?: {
      filters?: Array<Record<string, number>>;
    }): Promise<ThermalSerialPortLike>;
    getPorts(): Promise<ThermalSerialPortLike[]>;
  };
  usb?: {
    requestDevice(options: {
      filters: Array<Record<string, number>>;
    }): Promise<ThermalUsbDeviceLike>;
    getDevices(): Promise<ThermalUsbDeviceLike[]>;
  };
}

let activeSerialPort: ThermalSerialPortLike | null = null;
let activeUsbDevice: ThermalUsbDeviceLike | null = null;
let activeUsbEndpoint: { interfaceNumber: number; endpointNumber: number } | null = null;

const USB_THERMAL_FILTERS: Array<Record<string, number>> = [
  { classCode: 7 }, // USB Printer Class (Epson, Xprinter, Blueprint, Panda, Bixolon, dll.)
  { vendorId: 0x04b8 }, // Epson
  { vendorId: 0x0519 }, // Star Micronics
  { vendorId: 0x1504 }, // Bixolon
  { vendorId: 0x0483 }, // STMicro / POS Thermal
  { vendorId: 0x0416 }, // Winbond / POS-58
  { vendorId: 0x0fe6 }, // ICS / Kontron
  { vendorId: 0x1fc9 }, // NXP
  { vendorId: 0x1a86 }, // CH340 USB-Serial
  { vendorId: 0x067b }, // Prolific USB-Serial
  { vendorId: 0x10c4 }, // CP210x Silicon Labs
  { vendorId: 0x0403 }, // FTDI USB-Serial
  { vendorId: 0x4b43 }, // Rongta / Caysn
  { vendorId: 0x28e9 }, // GD32 Virtual COM / Printer
];

function getThermalNav(): NavigatorWithThermalApis | null {
  if (typeof navigator === 'undefined') return null;
  return navigator as unknown as NavigatorWithThermalApis;
}

export function getSavedThermalPaperWidth(): ThermalPaperWidth {
  if (typeof window === 'undefined') return 58;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_PAPER_MM);
    return raw === '80' ? 80 : 58;
  } catch {
    return 58;
  }
}

export function saveThermalPaperWidth(width: ThermalPaperWidth): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY_PAPER_MM, String(width));
  } catch {
    // Abaikan bila storage dibatasi
  }
}

export function getThermalHardwareSupport(): {
  serialSupported: boolean;
  usbSupported: boolean;
} {
  const nav = getThermalNav();
  return {
    serialSupported: Boolean(nav?.serial && typeof nav.serial.requestPort === 'function'),
    usbSupported: Boolean(nav?.usb && typeof nav.usb.requestDevice === 'function'),
  };
}

export function getConnectedPrinterSummary(): {
  kind: 'serial' | 'usb' | null;
  label: string | null;
} {
  if (activeSerialPort) {
    const info = activeSerialPort.getInfo?.();
    const suffix = info?.usbVendorId ? ` (VID ${info.usbVendorId.toString(16).toUpperCase()})` : '';
    return { kind: 'serial', label: `Printer Serial/COM Desktop${suffix}` };
  }
  if (activeUsbDevice) {
    const name =
      [activeUsbDevice.manufacturerName, activeUsbDevice.productName].filter(Boolean).join(' ') ||
      'Printer USB Thermal';
    return { kind: 'usb', label: name };
  }
  return { kind: null, label: null };
}

export async function disconnectDesktopThermalPrinter(): Promise<void> {
  if (activeSerialPort) {
    try {
      await activeSerialPort.close?.();
    } catch {
      // Abaikan error close port
    }
    activeSerialPort = null;
  }
  if (activeUsbDevice) {
    try {
      await activeUsbDevice.close?.();
    } catch {
      // Abaikan error close USB
    }
    activeUsbDevice = null;
    activeUsbEndpoint = null;
  }
}

function resolveUsbOutEndpoint(
  device: ThermalUsbDeviceLike,
): { interfaceNumber: number; endpointNumber: number } | null {
  const interfaces = device.configuration?.interfaces ?? [];
  for (const iface of interfaces) {
    const alts = iface.alternates ?? (iface.alternate ? [iface.alternate] : []);
    for (const alt of alts) {
      const outEp = alt.endpoints.find((ep) => ep.direction === 'out');
      if (outEp) {
        return {
          interfaceNumber: iface.interfaceNumber,
          endpointNumber: outEp.endpointNumber,
        };
      }
    }
  }
  return null;
}

export async function connectDesktopSerialPrinter(
  baudRate: ThermalBaudRate = 9600,
): Promise<{ ok: true; label: string } | { ok: false; error: string }> {
  const nav = getThermalNav();
  if (!nav?.serial) {
    return {
      ok: false,
      error:
        'Browser ini belum mendukung Web Serial API. Gunakan Chrome/Edge Desktop atau tombol "Cetak Struk (Printer Desktop)".',
    };
  }

  try {
    const port = await nav.serial.requestPort();
    if (!port.writable) {
      await port.open({ baudRate });
    }
    activeUsbDevice = null;
    activeUsbEndpoint = null;
    activeSerialPort = port;
    return { ok: true, label: getConnectedPrinterSummary().label ?? 'Printer Serial/COM' };
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.toLowerCase().includes('no port selected') || msg.toLowerCase().includes('cancel')) {
      return { ok: false, error: 'Pemilihan port printer dibatalkan.' };
    }
    return {
      ok: false,
      error:
        'Port printer tidak dapat dibuka langsung (kemungkinan sedang dipakai driver Windows). Gunakan tombol "Cetak Struk (Printer Desktop)".',
    };
  }
}

export async function connectDesktopUsbPrinter(): Promise<
  { ok: true; label: string } | { ok: false; error: string }
> {
  const nav = getThermalNav();
  if (!nav?.usb) {
    return {
      ok: false,
      error:
        'Browser ini belum mendukung WebUSB API. Gunakan Chrome/Edge Desktop atau tombol "Cetak Struk (Printer Desktop)".',
    };
  }

  try {
    const device = await nav.usb.requestDevice({ filters: USB_THERMAL_FILTERS });
    if (!device.opened) {
      await device.open();
    }
    if (!device.configuration) {
      await device.selectConfiguration(1);
    }
    const ep = resolveUsbOutEndpoint(device);
    if (!ep) {
      return {
        ok: false,
        error:
          'Endpoint cetak USB tidak ditemukan pada perangkat tersebut. Gunakan tombol "Cetak Struk (Printer Desktop)".',
      };
    }
    await device.claimInterface(ep.interfaceNumber);
    activeSerialPort = null;
    activeUsbDevice = device;
    activeUsbEndpoint = ep;
    return { ok: true, label: getConnectedPrinterSummary().label ?? 'Printer USB Thermal' };
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.toLowerCase().includes('no device selected') || msg.toLowerCase().includes('cancel')) {
      return { ok: false, error: 'Pemilihan printer USB dibatalkan.' };
    }
    return {
      ok: false,
      error:
        'Printer USB sedang dikelola oleh driver sistem Windows (Access Denied). Silakan klik "Cetak Struk (Printer Desktop)" untuk mencetak langsung lewat driver Windows.',
    };
  }
}

export async function sendEscPosBytesToDesktopPrinter(
  bytes: Uint8Array,
  baudRate: ThermalBaudRate = 9600,
): Promise<{ ok: true; via: 'serial' | 'usb' } | { ok: false; error: string }> {
  if (activeSerialPort) {
    try {
      if (!activeSerialPort.writable) {
        await activeSerialPort.open({ baudRate });
      }
      const writable = activeSerialPort.writable;
      if (!writable) {
        return { ok: false, error: 'Port serial printer tidak memiliki saluran tulis.' };
      }
      const writer = writable.getWriter();
      try {
        await writer.write(bytes);
      } finally {
        writer.releaseLock();
      }
      return { ok: true, via: 'serial' };
    } catch {
      return {
        ok: false,
        error:
          'Gagal mengirim data ke port printer Serial/COM. Periksa kabel printer atau gunakan "Cetak Struk (Printer Desktop)".',
      };
    }
  }

  if (activeUsbDevice && activeUsbEndpoint) {
    try {
      if (!activeUsbDevice.opened) {
        await activeUsbDevice.open();
        if (!activeUsbDevice.configuration) {
          await activeUsbDevice.selectConfiguration(1);
        }
        await activeUsbDevice.claimInterface(activeUsbEndpoint.interfaceNumber);
      }
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      await activeUsbDevice.transferOut(activeUsbEndpoint.endpointNumber, copy);
      return { ok: true, via: 'usb' };
    } catch {
      return {
        ok: false,
        error:
          'Gagal mengirim data ke printer USB. Pastikan printer menyala atau gunakan "Cetak Struk (Printer Desktop)".',
      };
    }
  }

  return {
    ok: false,
    error: 'Belum ada mesin printer USB/Serial yang terhubung langsung.',
  };
}

function formatMethodLabel(method: string, provider: string | null): string {
  if (method === 'cash') return 'Tunai di Kasir';
  if (provider === 'manual_transfer') return 'Transfer Bank';
  if (provider === 'manual_qris') return 'QRIS (Admin)';
  if (provider === 'manual_transfer_kasir') return 'Transfer Kasir';
  if (provider === 'qris_kasir') return 'QRIS Kasir';
  if (provider === 'mock') return 'QRIS Online';
  return provider ? `Online (${provider})` : 'Transfer / Online';
}

export function buildThermalReceiptData(params: {
  booking: AdminBookingItem;
  payments?: ReceiptSourcePayment[];
  venueName?: string;
  venueAddress?: string;
  venuePhone?: string;
  cashierName?: string | null;
  printedAt?: Date;
}): ThermalReceiptData {
  const {
    booking,
    payments = [],
    venueName = 'SOB.7 Mini Soccer',
    venueAddress = 'Jl. Neglasari, Kec. Kadungora, Garut',
    venuePhone = '6285284661686',
    cashierName = null,
    printedAt = new Date(),
  } = params;

  const paidRecords = payments
    .filter((p) => p.status === 'PAID')
    .sort(
      (a, b) =>
        new Date(a.paidAt ?? a.createdAt).getTime() - new Date(b.paidAt ?? b.createdAt).getTime(),
    );

  const paymentLines: ThermalReceiptPaymentLine[] =
    paidRecords.length > 0
      ? paidRecords.map((p) => ({
          id: p.id,
          label: p.type === 'PELUNASAN' ? 'Pelunasan' : 'Uang Muka (DP)',
          methodLabel: formatMethodLabel(p.method, p.provider),
          amount: p.amount,
          paidAtLabel: formatJakartaDateTime(p.paidAt ?? p.createdAt),
          receivedBy: p.receivedByName ?? null,
        }))
      : booking.paidAmount > 0
        ? [
            {
              id: `summary-${booking.id}`,
              label: booking.remainingAmount <= 0 ? 'Pembayaran Lunas' : 'Pembayaran DP',
              methodLabel: booking.source === 'offline' ? 'Loket Kasir' : 'Pembayaran Tercatat',
              amount: booking.paidAmount,
              paidAtLabel: formatJakartaDateTime(booking.createdAt),
              receivedBy: cashierName,
            },
          ]
        : [];

  const resolvedCashier =
    cashierName ?? [...paidRecords].reverse().find((p) => p.receivedByName)?.receivedByName ?? null;

  return {
    venueName,
    venueAddress,
    venuePhone,
    bookingCode: booking.code,
    bookingStatusLabel: getBookingStatusMeta(booking.status).label,
    paymentStatusLabel: getPaymentStatusMeta(booking.paymentStatus).label,
    isPaidInFull: booking.remainingAmount <= 0 && booking.paymentStatus === 'PAID',
    customerName: booking.customerName,
    customerPhone: booking.customerPhone,
    scheduleDateLabel: booking.startAt ? formatJakartaDate(booking.startAt) : '-',
    scheduleTimeLabel: formatJakartaTimeRange(booking.startAt, booking.endAt),
    sourceLabel: getBookingSourceLabel(booking.source),
    totalAmount: booking.totalAmount,
    paidAmount: booking.paidAmount,
    remainingAmount: booking.remainingAmount,
    cashierName: resolvedCashier,
    printedAtLabel: formatJakartaDateTime(printedAt.toISOString()),
    paymentLines,
  };
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderThermalReceiptHtml(
  receipt: ThermalReceiptData,
  paperWidth: ThermalPaperWidth = 58,
): string {
  const paymentRowsHtml =
    receipt.paymentLines.length === 0
      ? `<div class="row"><span>Belum ada pembayaran</span><span>Rp 0</span></div>`
      : receipt.paymentLines
          .map(
            (line) => `
          <div class="pay-item">
            <div class="row bold">
              <span>${escapeHtml(line.label)}</span>
              <span>${escapeHtml(formatIdr(line.amount))}</span>
            </div>
            <div class="sub">${escapeHtml(line.methodLabel)} · ${escapeHtml(line.paidAtLabel)}</div>
          </div>`,
          )
          .join('');

  return `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <title>Struk ${escapeHtml(receipt.bookingCode)} - ${escapeHtml(receipt.venueName)}</title>
  <style>${getThermalTicketBaseCss(paperWidth)}</style>
</head>
<body>
  <div class="ticket">
    <div class="center">
      <p class="title">${escapeHtml(receipt.venueName.toUpperCase())}</p>
      <p class="muted">${escapeHtml(receipt.venueAddress)}</p>
      <p class="muted">WA/Telp: ${escapeHtml(receipt.venuePhone)}</p>
      <p class="bold" style="margin:4px 0 0;">STRUK PEMBAYARAN LOKET</p>
    </div>

    <div class="sep"></div>

    <div class="row"><span>Kode Booking</span><span class="bold">${escapeHtml(receipt.bookingCode)}</span></div>
    <div class="row"><span>Waktu Cetak</span><span class="wrap-right">${escapeHtml(receipt.printedAtLabel)}</span></div>
    ${
      receipt.cashierName
        ? `<div class="row"><span>Kasir</span><span class="wrap-right">${escapeHtml(receipt.cashierName)}</span></div>`
        : ''
    }
    <div class="row"><span>Pelanggan</span><span class="wrap-right">${escapeHtml(receipt.customerName)}</span></div>
    <div class="row"><span>No. HP</span><span>${escapeHtml(receipt.customerPhone)}</span></div>

    <div class="sep"></div>

    <div class="row"><span>Tgl Main</span><span class="wrap-right">${escapeHtml(receipt.scheduleDateLabel)}</span></div>
    <div class="row"><span>Jam Main</span><span class="bold">${escapeHtml(receipt.scheduleTimeLabel)}</span></div>
    <div class="row"><span>Sumber</span><span class="wrap-right">${escapeHtml(receipt.sourceLabel)}</span></div>
    <div class="row"><span>Status</span><span class="bold">${escapeHtml(receipt.bookingStatusLabel)}</span></div>

    <div class="sep"></div>

    <div class="bold" style="margin-bottom:3px;">RINCIAN PEMBAYARAN</div>
    ${paymentRowsHtml}

    <div class="sep"></div>

    <div class="row"><span>Total Biaya</span><span>${escapeHtml(formatIdr(receipt.totalAmount))}</span></div>
    <div class="row bold"><span>Total Dibayar</span><span>${escapeHtml(formatIdr(receipt.paidAmount))}</span></div>
    <div class="row bold"><span>Sisa Tagihan</span><span>${escapeHtml(formatIdr(receipt.remainingAmount))}</span></div>

    <div class="stamp">
      ${receipt.isPaidInFull ? '*** LUNAS ***' : '*** BELUM LUNAS / DP ***'}
    </div>

    <div class="code-box">${escapeHtml(receipt.bookingCode)}</div>

    <div class="center muted" style="margin-top:6px;">
      Simpan struk ini sebagai bukti pembayaran resmi di arena.
      <br />Terima kasih telah bermain!
    </div>

    <div class="feed"></div>
  </div>
</body>
</html>`;
}

function formatCanteenMethodLabel(method: CanteenSalePaymentMethod): string {
  if (method === 'cash') return 'Tunai di Kasir';
  if (method === 'qris') return 'QRIS Kasir';
  return 'Transfer Bank / Kasir';
}

export function buildCanteenThermalReceiptData(params: {
  sale: CanteenSaleRecord;
  venueName?: string;
  venueAddress?: string;
  venuePhone?: string;
  printedAt?: Date;
}): CanteenThermalReceiptData {
  const {
    sale,
    venueName = 'SOB.7 Mini Soccer',
    venueAddress = 'Jl. Neglasari, Kec. Kadungora, Garut',
    venuePhone = '6285284661686',
    printedAt = new Date(),
  } = params;

  return {
    venueName,
    venueAddress,
    venuePhone,
    receiptCode: sale.receiptCode,
    customerName: sale.customerName,
    paymentMethodLabel: formatCanteenMethodLabel(sale.paymentMethod),
    saleDateLabel: formatJakartaDateTime(sale.createdAt),
    cashierName: sale.cashierName ?? null,
    printedAtLabel: formatJakartaDateTime(printedAt.toISOString()),
    notes: sale.notes ?? null,
    totalAmount: sale.totalAmount,
    paidAmount: sale.paidAmount,
    changeAmount: sale.changeAmount,
    items: sale.items.map((item) => ({
      id: item.id,
      itemName: item.itemName,
      unit: item.itemUnit,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      subtotal: item.subtotal,
    })),
  };
}

function getThermalTicketBaseCss(paperWidth: ThermalPaperWidth): string {
  const printableWidth = paperWidth === 58 ? '48mm' : '72mm';
  const baseFontPx = paperWidth === 58 ? '11px' : '12px';
  const titleFontPx = paperWidth === 58 ? '14px' : '16px';
  return `
    @page {
      size: ${paperWidth}mm auto;
      margin: 0;
    }
    * {
      box-sizing: border-box;
    }
    html, body {
      margin: 0;
      padding: 0;
      background: #ffffff;
      color: #000000;
      font-family: 'Courier New', Consolas, 'Liberation Mono', monospace;
      font-size: ${baseFontPx};
      line-height: 1.35;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .ticket {
      width: ${printableWidth};
      margin: 0 auto;
      padding: 3mm 1.5mm 10mm;
    }
    .center { text-align: center; }
    .bold { font-weight: 700; }
    .title {
      font-size: ${titleFontPx};
      font-weight: 900;
      letter-spacing: 0.4px;
      margin: 0;
    }
    .muted { font-size: 10px; margin: 1px 0; }
    .sep { border-top: 1px dashed #000000; margin: 6px 0; }
    .row {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 6px;
      margin: 2px 0;
    }
    .row span:last-child { text-align: right; white-space: nowrap; }
    .wrap-right { text-align: right; word-break: break-word; }
    .pay-item { margin: 4px 0; }
    .sub { font-size: 9.5px; margin-top: 1px; }
    .stamp {
      margin: 8px 0 6px;
      padding: 4px 6px;
      border: 1.5px solid #000000;
      text-align: center;
      font-weight: 900;
      letter-spacing: 0.8px;
    }
    .code-box {
      margin-top: 6px;
      padding: 4px;
      border: 1px dashed #000000;
      text-align: center;
      font-size: 13px;
      font-weight: 900;
      letter-spacing: 1.5px;
    }
    .feed { height: 8mm; }
  `;
}

export function renderCanteenThermalReceiptHtml(
  receipt: CanteenThermalReceiptData,
  paperWidth: ThermalPaperWidth = 58,
): string {
  const itemRowsHtml =
    receipt.items.length === 0
      ? `<div class="row"><span>Tidak ada item</span><span>Rp 0</span></div>`
      : receipt.items
          .map(
            (line) => `
          <div class="pay-item">
            <div class="row bold">
              <span>${escapeHtml(line.itemName)}</span>
              <span>${escapeHtml(formatIdr(line.subtotal))}</span>
            </div>
            <div class="sub">${escapeHtml(String(line.quantity))} ${escapeHtml(line.unit)} x ${escapeHtml(formatIdr(line.unitPrice))}</div>
          </div>`,
          )
          .join('');

  return `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <title>Struk Kantin ${escapeHtml(receipt.receiptCode)} - ${escapeHtml(receipt.venueName)}</title>
  <style>${getThermalTicketBaseCss(paperWidth)}</style>
</head>
<body>
  <div class="ticket">
    <div class="center">
      <p class="title">${escapeHtml(receipt.venueName.toUpperCase())}</p>
      <p class="muted">${escapeHtml(receipt.venueAddress)}</p>
      <p class="muted">WA/Telp: ${escapeHtml(receipt.venuePhone)}</p>
      <p class="bold" style="margin:4px 0 0;">STRUK PEMBELIAN KANTIN</p>
    </div>

    <div class="sep"></div>

    <div class="row"><span>Kode Struk</span><span class="bold">${escapeHtml(receipt.receiptCode)}</span></div>
    <div class="row"><span>Waktu</span><span class="wrap-right">${escapeHtml(receipt.saleDateLabel)}</span></div>
    ${
      receipt.cashierName
        ? `<div class="row"><span>Kasir</span><span class="wrap-right">${escapeHtml(receipt.cashierName)}</span></div>`
        : ''
    }
    <div class="row"><span>Pelanggan</span><span class="bold wrap-right">${escapeHtml(receipt.customerName)}</span></div>
    <div class="row"><span>Metode</span><span class="wrap-right">${escapeHtml(receipt.paymentMethodLabel)}</span></div>

    <div class="sep"></div>

    <div class="bold" style="margin-bottom:3px;">RINCIAN BELANJA</div>
    ${itemRowsHtml}
    ${
      receipt.notes
        ? `<div class="sub" style="margin-top:4px;">Catatan: ${escapeHtml(receipt.notes)}</div>`
        : ''
    }

    <div class="sep"></div>

    <div class="row bold"><span>Total Belanja</span><span>${escapeHtml(formatIdr(receipt.totalAmount))}</span></div>
    <div class="row"><span>Dibayar</span><span>${escapeHtml(formatIdr(receipt.paidAmount))}</span></div>
    <div class="row bold"><span>Kembalian</span><span>${escapeHtml(formatIdr(receipt.changeAmount))}</span></div>

    <div class="stamp">*** LUNAS ***</div>

    <div class="code-box">${escapeHtml(receipt.receiptCode)}</div>

    <div class="center muted" style="margin-top:6px;">
      Terima kasih telah berbelanja di Kantin ${escapeHtml(receipt.venueName)}!
    </div>

    <div class="feed"></div>
  </div>
</body>
</html>`;
}

function printHtmlViaThermalDriver(html: string): boolean {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return false;
  }

  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.style.opacity = '0';

  const cleanupIframe = () => {
    setTimeout(() => {
      iframe.remove();
    }, 800);
  };

  document.body.appendChild(iframe);
  const frameDoc = iframe.contentDocument ?? iframe.contentWindow?.document;

  if (frameDoc && iframe.contentWindow) {
    frameDoc.open();
    frameDoc.write(html);
    frameDoc.close();

    const win = iframe.contentWindow;
    win.addEventListener('afterprint', cleanupIframe, { once: true });
    setTimeout(() => {
      try {
        win.focus();
        win.print();
      } finally {
        setTimeout(cleanupIframe, 2500);
      }
    }, 120);
    return true;
  }

  iframe.remove();
  const popup = window.open('', '_blank', 'width=360,height=640');
  if (!popup) return false;
  popup.document.open();
  popup.document.write(html);
  popup.document.close();
  popup.focus();
  popup.print();
  return true;
}

export function printThermalReceiptViaDriver(
  receipt: ThermalReceiptData,
  paperWidth: ThermalPaperWidth = 58,
): boolean {
  return printHtmlViaThermalDriver(renderThermalReceiptHtml(receipt, paperWidth));
}

export function printCanteenThermalReceiptViaDriver(
  receipt: CanteenThermalReceiptData,
  paperWidth: ThermalPaperWidth = 58,
): boolean {
  return printHtmlViaThermalDriver(renderCanteenThermalReceiptHtml(receipt, paperWidth));
}

function toAscii(text: string): string {
  return text
    .replace(/[–—]/g, '-')
    .replace(/·/g, '|')
    .replace(/[^\x20-\x7e]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatRupiahAscii(amount: number): string {
  return `Rp ${Math.round(amount).toLocaleString('id-ID')}`;
}

function formatTwoColLine(left: string, right: string, cols: number): string {
  const l = toAscii(left);
  const r = toAscii(right);
  if (l.length + 1 + r.length <= cols) {
    return `${l}${' '.repeat(cols - l.length - r.length)}${r}`;
  }
  const maxLeft = Math.max(4, cols - r.length - 1);
  return `${l.slice(0, maxLeft)} ${r}`.slice(0, cols);
}

function wrapAsciiText(text: string, cols: number): string[] {
  const clean = toAscii(text);
  if (!clean) return [];
  const words = clean.split(' ');
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    if (!current) {
      current = word.slice(0, cols);
    } else if (current.length + 1 + word.length <= cols) {
      current += ` ${word}`;
    } else {
      lines.push(current);
      current = word.slice(0, cols);
    }
  }
  if (current) lines.push(current);
  return lines;
}

function encodeAsciiBytes(str: string): number[] {
  const out: number[] = [];
  for (let i = 0; i < str.length; i += 1) {
    const code = str.charCodeAt(i);
    out.push(code >= 0x20 && code <= 0x7e ? code : code === 0x0a ? 0x0a : 0x20);
  }
  return out;
}

export function formatEscPosReceipt(
  receipt: ThermalReceiptData,
  paperWidth: ThermalPaperWidth = 58,
): Uint8Array {
  const cols = paperWidth === 58 ? 32 : 48;
  const divider = `${'-'.repeat(cols)}\n`;
  const buf: number[] = [];

  const pushCmd = (...cmd: number[]) => buf.push(...cmd);
  const pushText = (txt: string) => buf.push(...encodeAsciiBytes(txt));
  const pushLine = (txt = '') => pushText(`${txt}\n`);

  // ESC @ Initialize
  pushCmd(0x1b, 0x40);

  // Center Header
  pushCmd(0x1b, 0x61, 0x01); // Center
  pushCmd(0x1b, 0x45, 0x01); // Bold on
  pushCmd(0x1d, 0x21, 0x01); // Double height
  pushLine(toAscii(receipt.venueName.toUpperCase()).slice(0, cols));
  pushCmd(0x1d, 0x21, 0x00); // Normal size
  pushCmd(0x1b, 0x45, 0x00); // Bold off

  for (const line of wrapAsciiText(receipt.venueAddress, cols)) {
    pushLine(line);
  }
  pushLine(`Telp/WA: ${toAscii(receipt.venuePhone)}`.slice(0, cols));
  pushCmd(0x1b, 0x45, 0x01);
  pushLine('STRUK PEMBAYARAN LOKET');
  pushCmd(0x1b, 0x45, 0x00);

  // Left align body
  pushCmd(0x1b, 0x61, 0x00);
  pushText(divider);
  pushLine(formatTwoColLine('Kode Booking', receipt.bookingCode, cols));
  pushLine(formatTwoColLine('Cetak', receipt.printedAtLabel, cols));
  if (receipt.cashierName) {
    pushLine(formatTwoColLine('Kasir', receipt.cashierName, cols));
  }
  pushLine(formatTwoColLine('Pelanggan', receipt.customerName, cols));
  pushLine(formatTwoColLine('No. HP', receipt.customerPhone, cols));

  pushText(divider);
  pushLine(formatTwoColLine('Tgl Main', receipt.scheduleDateLabel, cols));
  pushLine(formatTwoColLine('Jam Main', receipt.scheduleTimeLabel, cols));
  pushLine(formatTwoColLine('Sumber', receipt.sourceLabel, cols));
  pushLine(formatTwoColLine('Status', receipt.bookingStatusLabel, cols));

  pushText(divider);
  pushCmd(0x1b, 0x45, 0x01);
  pushLine('RINCIAN PEMBAYARAN');
  pushCmd(0x1b, 0x45, 0x00);

  if (receipt.paymentLines.length === 0) {
    pushLine(formatTwoColLine('Belum ada pembayaran', formatRupiahAscii(0), cols));
  } else {
    for (const line of receipt.paymentLines) {
      pushLine(formatTwoColLine(line.label, formatRupiahAscii(line.amount), cols));
      pushLine(`  ${toAscii(line.methodLabel)}`.slice(0, cols));
    }
  }

  pushText(divider);
  pushLine(formatTwoColLine('Total Biaya', formatRupiahAscii(receipt.totalAmount), cols));
  pushCmd(0x1b, 0x45, 0x01);
  pushLine(formatTwoColLine('Total Dibayar', formatRupiahAscii(receipt.paidAmount), cols));
  pushLine(formatTwoColLine('Sisa Tagihan', formatRupiahAscii(receipt.remainingAmount), cols));
  pushCmd(0x1b, 0x45, 0x00);

  pushText(divider);
  pushCmd(0x1b, 0x61, 0x01); // Center stamp
  pushCmd(0x1b, 0x45, 0x01);
  pushLine(receipt.isPaidInFull ? '*** STATUS: LUNAS ***' : '*** BELUM LUNAS / DP ***');
  pushCmd(0x1b, 0x45, 0x00);
  pushLine('');
  pushLine('Terima kasih telah bermain');
  pushLine('di SOB.7 Mini Soccer!');

  // Feed 4 lines & Partial Cut
  pushCmd(0x1b, 0x64, 0x04);
  pushCmd(0x1d, 0x56, 0x42, 0x03);

  return new Uint8Array(buf);
}

export function formatCanteenEscPosReceipt(
  receipt: CanteenThermalReceiptData,
  paperWidth: ThermalPaperWidth = 58,
): Uint8Array {
  const cols = paperWidth === 58 ? 32 : 48;
  const divider = `${'-'.repeat(cols)}\n`;
  const buf: number[] = [];

  const pushCmd = (...cmd: number[]) => buf.push(...cmd);
  const pushText = (txt: string) => buf.push(...encodeAsciiBytes(txt));
  const pushLine = (txt = '') => pushText(`${txt}\n`);

  pushCmd(0x1b, 0x40);

  pushCmd(0x1b, 0x61, 0x01);
  pushCmd(0x1b, 0x45, 0x01);
  pushCmd(0x1d, 0x21, 0x01);
  pushLine(toAscii(receipt.venueName.toUpperCase()).slice(0, cols));
  pushCmd(0x1d, 0x21, 0x00);
  pushCmd(0x1b, 0x45, 0x00);

  for (const line of wrapAsciiText(receipt.venueAddress, cols)) {
    pushLine(line);
  }
  pushLine(`Telp/WA: ${toAscii(receipt.venuePhone)}`.slice(0, cols));
  pushCmd(0x1b, 0x45, 0x01);
  pushLine('STRUK PEMBELIAN KANTIN');
  pushCmd(0x1b, 0x45, 0x00);

  pushCmd(0x1b, 0x61, 0x00);
  pushText(divider);
  pushLine(formatTwoColLine('Kode Struk', receipt.receiptCode, cols));
  pushLine(formatTwoColLine('Waktu', receipt.saleDateLabel, cols));
  if (receipt.cashierName) {
    pushLine(formatTwoColLine('Kasir', receipt.cashierName, cols));
  }
  pushLine(formatTwoColLine('Pelanggan', receipt.customerName, cols));
  pushLine(formatTwoColLine('Metode', receipt.paymentMethodLabel, cols));

  pushText(divider);
  pushCmd(0x1b, 0x45, 0x01);
  pushLine('RINCIAN BELANJA');
  pushCmd(0x1b, 0x45, 0x00);

  for (const item of receipt.items) {
    pushLine(formatTwoColLine(item.itemName, formatRupiahAscii(item.subtotal), cols));
    pushLine(
      `  ${item.quantity} ${toAscii(item.unit)} x ${formatRupiahAscii(item.unitPrice)}`.slice(
        0,
        cols,
      ),
    );
  }

  if (receipt.notes) {
    for (const line of wrapAsciiText(`Catatan: ${receipt.notes}`, cols)) {
      pushLine(line);
    }
  }

  pushText(divider);
  pushCmd(0x1b, 0x45, 0x01);
  pushLine(formatTwoColLine('Total Belanja', formatRupiahAscii(receipt.totalAmount), cols));
  pushCmd(0x1b, 0x45, 0x00);
  pushLine(formatTwoColLine('Dibayar', formatRupiahAscii(receipt.paidAmount), cols));
  pushCmd(0x1b, 0x45, 0x01);
  pushLine(formatTwoColLine('Kembalian', formatRupiahAscii(receipt.changeAmount), cols));
  pushCmd(0x1b, 0x45, 0x00);

  pushText(divider);
  pushCmd(0x1b, 0x61, 0x01);
  pushCmd(0x1b, 0x45, 0x01);
  pushLine('*** STATUS: LUNAS ***');
  pushCmd(0x1b, 0x45, 0x00);
  pushLine('');
  pushLine('Terima kasih telah berbelanja');
  pushLine(`di Kantin ${toAscii(receipt.venueName)}!`.slice(0, cols));

  pushCmd(0x1b, 0x64, 0x04);
  pushCmd(0x1d, 0x56, 0x42, 0x03);

  return new Uint8Array(buf);
}

export function formatEscPosTestPrint(paperWidth: ThermalPaperWidth = 58): Uint8Array {
  const cols = paperWidth === 58 ? 32 : 48;
  const buf: number[] = [];
  const pushCmd = (...cmd: number[]) => buf.push(...cmd);
  const pushLine = (txt = '') => buf.push(...encodeAsciiBytes(`${txt}\n`));

  pushCmd(0x1b, 0x40);
  pushCmd(0x1b, 0x61, 0x01);
  pushCmd(0x1b, 0x45, 0x01);
  pushLine('SOB.7 MINI SOCCER');
  pushCmd(0x1b, 0x45, 0x00);
  pushLine('TES KONEKSI THERMAL PRINTER');
  pushLine('-'.repeat(cols));
  pushLine(`Lebar Kertas: ${paperWidth}mm (${cols} kolom)`);
  pushLine('Status: PRINTER SIAP DIGUNAKAN');
  pushCmd(0x1b, 0x64, 0x04);
  pushCmd(0x1d, 0x56, 0x42, 0x03);

  return new Uint8Array(buf);
}
