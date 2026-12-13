import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildCanteenThermalReceiptData,
  buildThermalReceiptData,
  connectDesktopSerialPrinter,
  disconnectDesktopThermalPrinter,
  formatCanteenEscPosReceipt,
  formatEscPosReceipt,
  formatEscPosTestPrint,
  renderCanteenThermalReceiptHtml,
  renderThermalReceiptHtml,
  sendEscPosBytesToDesktopPrinter,
  type ThermalSerialPortLike,
} from '@/lib/thermal-receipt';
import type { AdminBookingItem } from '@/modules/admin/booking-service';
import type { CanteenSaleRecord } from '@/modules/inventory/service';

afterEach(async () => {
  await disconnectDesktopThermalPrinter();
  vi.unstubAllGlobals();
});

const paidBooking: AdminBookingItem = {
  id: 'bk-paid-1',
  code: 'LUNAS01',
  status: 'CHECKED_IN',
  paymentStatus: 'PAID',
  source: 'offline',
  userId: null,
  customerName: 'Tim Maung Bandung',
  customerPhone: '+6281277778888',
  startAt: '2026-12-01T10:00:00Z',
  endAt: '2026-12-01T12:00:00Z',
  totalAmount: 1_200_000,
  paidAmount: 1_200_000,
  remainingAmount: 0,
  plannedPayAmount: 1_200_000,
  expiresAt: null,
  needsAdminReview: false,
  reviewNote: null,
  policyVersion: 'v1',
  createdAt: '2026-12-01T08:00:00Z',
};

describe('Thermal receipt formatting & desktop ESC/POS integration', () => {
  it('membangun data struk lunas lengkap dari riwayat DP & pelunasan', () => {
    const receipt = buildThermalReceiptData({
      booking: paidBooking,
      payments: [
        {
          id: 'p1',
          type: 'DP',
          method: 'online',
          provider: 'mock',
          amount: 600_000,
          status: 'PAID',
          paidAt: '2026-12-01T08:05:00Z',
          createdAt: '2026-12-01T08:05:00Z',
          receivedByName: null,
        },
        {
          id: 'p2',
          type: 'PELUNASAN',
          method: 'cash',
          provider: null,
          amount: 600_000,
          status: 'PAID',
          paidAt: '2026-12-01T09:50:00Z',
          createdAt: '2026-12-01T09:50:00Z',
          receivedByName: 'Kasir Raka',
        },
      ],
      venueName: 'SOB.7 Mini Soccer Garut',
      venueAddress: 'Jl. Neglasari Kadungora',
      venuePhone: '6281100000002',
    });

    expect(receipt.isPaidInFull).toBe(true);
    expect(receipt.remainingAmount).toBe(0);
    expect(receipt.cashierName).toBe('Kasir Raka');
    expect(receipt.paymentLines).toHaveLength(2);
    expect(receipt.paymentLines[0]?.label).toBe('Uang Muka (DP)');
    expect(receipt.paymentLines[1]?.label).toBe('Pelunasan');
    expect(receipt.paymentLines[1]?.methodLabel).toBe('Tunai di Kasir');
  });

  it('menghasilkan HTML cetak ukuran kertas kecil 58mm dan 80mm dengan escaping aman', () => {
    const receipt = buildThermalReceiptData({
      booking: {
        ...paidBooking,
        customerName: 'Tim <Script> FC',
      },
      payments: [],
    });

    const html58 = renderThermalReceiptHtml(receipt, 58);
    expect(html58).toContain('size: 58mm auto;');
    expect(html58).toContain('width: 48mm;');
    expect(html58).toContain('*** LUNAS ***');
    expect(html58).toContain('Tim &lt;Script&gt; FC');
    expect(html58).not.toContain('<Script>');

    const html80 = renderThermalReceiptHtml(receipt, 80);
    expect(html80).toContain('size: 80mm auto;');
    expect(html80).toContain('width: 72mm;');
  });

  it('menghasilkan byte ESC/POS 58mm & 80mm lengkap dengan init ESC @, status LUNAS, dan auto-cut', () => {
    const receipt = buildThermalReceiptData({
      booking: paidBooking,
      payments: [],
      cashierName: 'Admin Kasir',
    });

    const bytes58 = formatEscPosReceipt(receipt, 58);
    expect(bytes58[0]).toBe(0x1b);
    expect(bytes58[1]).toBe(0x40);
    expect(bytes58.slice(-4)).toEqual(new Uint8Array([0x1d, 0x56, 0x42, 0x03]));

    const text58 = Buffer.from(bytes58).toString('latin1');
    expect(text58).toContain('SOB.7 MINI SOCCER');
    expect(text58).toContain('LUNAS01');
    expect(text58).toContain('*** STATUS: LUNAS ***');

    const testBytes = formatEscPosTestPrint(80);
    expect(Buffer.from(testBytes).toString('latin1')).toContain('Lebar Kertas: 80mm (48 kolom)');
  });

  it('menghubungkan Web Serial printer desktop dan mengirim byte ESC/POS', async () => {
    const writtenChunks: Uint8Array[] = [];
    const mockPort: ThermalSerialPortLike = {
      writable: {
        getWriter: () => ({
          write: async (chunk: Uint8Array) => {
            writtenChunks.push(chunk);
          },
          releaseLock: () => undefined,
        }),
      },
      open: vi.fn().mockResolvedValue(undefined),
      close: vi.fn().mockResolvedValue(undefined),
      getInfo: () => ({ usbVendorId: 0x04b8 }),
    };

    vi.stubGlobal('navigator', {
      serial: {
        requestPort: vi.fn().mockResolvedValue(mockPort),
        getPorts: vi.fn().mockResolvedValue([mockPort]),
      },
    });

    const conn = await connectDesktopSerialPrinter(9600);
    expect(conn.ok).toBe(true);
    if (conn.ok) {
      expect(conn.label).toContain('4B8');
    }

    const receipt = buildThermalReceiptData({ booking: paidBooking });
    const bytes = formatEscPosReceipt(receipt, 58);
    const sendRes = await sendEscPosBytesToDesktopPrinter(bytes, 9600);

    expect(sendRes).toEqual({ ok: true, via: 'serial' });
    expect(writtenChunks).toHaveLength(1);
    expect(writtenChunks[0]).toEqual(bytes);
  });

  it('membangun struk thermal kantin (58mm/80mm & ESC/POS) lengkap dengan nama pelanggan dan rincian belanja', () => {
    const sampleSale: CanteenSaleRecord = {
      id: 'sale-1',
      receiptCode: 'KNT-8A9B2C',
      customerName: 'Tim <Elang> FC',
      paymentMethod: 'cash',
      totalAmount: 26_000,
      paidAmount: 50_000,
      changeAmount: 24_000,
      notes: 'Pakai es batu',
      saleDate: '2026-12-13',
      cashierName: 'Kasir Raka',
      createdAt: '2026-12-13T06:15:00Z',
      items: [
        {
          id: 'line-1',
          saleId: 'sale-1',
          itemId: 'item-1',
          itemName: 'Pocari Sweat',
          itemUnit: 'botol',
          unitPrice: 8_000,
          quantity: 2,
          subtotal: 16_000,
        },
        {
          id: 'line-2',
          saleId: 'sale-1',
          itemId: 'item-2',
          itemName: 'Teh Pucuk',
          itemUnit: 'botol',
          unitPrice: 5_000,
          quantity: 2,
          subtotal: 10_000,
        },
      ],
    };

    const receipt = buildCanteenThermalReceiptData({
      sale: sampleSale,
      venueName: 'SOB.7 Mini Soccer',
      venueAddress: 'Jl. Neglasari, Garut',
      venuePhone: '6285284661686',
    });

    expect(receipt.receiptCode).toBe('KNT-8A9B2C');
    expect(receipt.customerName).toBe('Tim <Elang> FC');
    expect(receipt.paymentMethodLabel).toBe('Tunai di Kasir');
    expect(receipt.totalAmount).toBe(26_000);
    expect(receipt.changeAmount).toBe(24_000);

    const html58 = renderCanteenThermalReceiptHtml(receipt, 58);
    expect(html58).toContain('STRUK PEMBELIAN KANTIN');
    expect(html58).toContain('KNT-8A9B2C');
    expect(html58).toContain('Tim &lt;Elang&gt; FC');
    expect(html58).not.toContain('Tim <Elang> FC');
    expect(html58).toContain('Pocari Sweat');
    expect(html58).toContain('*** LUNAS ***');

    const bytes58 = formatCanteenEscPosReceipt(receipt, 58);
    expect(bytes58[0]).toBe(0x1b);
    expect(bytes58[1]).toBe(0x40);
    expect(bytes58.slice(-4)).toEqual(new Uint8Array([0x1d, 0x56, 0x42, 0x03]));
    const escText = Buffer.from(bytes58).toString('latin1');
    expect(escText).toContain('STRUK PEMBELIAN KANTIN');
    expect(escText).toContain('KNT-8A9B2C');
    expect(escText).toContain('Tim <Elang> FC');
    expect(escText).toContain('*** STATUS: LUNAS ***');
  });
});
