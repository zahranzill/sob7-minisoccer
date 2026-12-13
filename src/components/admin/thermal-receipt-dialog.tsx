'use client';

import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Printer, Settings2, Sparkles, Unplug, Usb, Cable } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from 'cn';
import { formatIdr } from '@/lib/format';
import {
  buildCanteenThermalReceiptData,
  buildThermalReceiptData,
  connectDesktopSerialPrinter,
  connectDesktopUsbPrinter,
  disconnectDesktopThermalPrinter,
  formatCanteenEscPosReceipt,
  formatEscPosReceipt,
  formatEscPosTestPrint,
  getConnectedPrinterSummary,
  getSavedThermalPaperWidth,
  getThermalHardwareSupport,
  printCanteenThermalReceiptViaDriver,
  printThermalReceiptViaDriver,
  saveThermalPaperWidth,
  sendEscPosBytesToDesktopPrinter,
  type ReceiptSourcePayment,
  type ThermalBaudRate,
  type ThermalPaperWidth,
} from '@/lib/thermal-receipt';
import type { AdminBookingItem } from '@/modules/admin/booking-service';
import type { CanteenSaleRecord } from '@/modules/inventory/service';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

interface ReceiptApiResponse {
  booking: AdminBookingItem;
  payments: ReceiptSourcePayment[];
  whatsappNumber: string;
  venueName: string;
  venueAddress: string;
  cashierName: string;
}

function ThermalPrinterDialogShell({
  open,
  onOpenChange,
  dialogTitle,
  bannerMessage,
  loadingRemote,
  hasReceipt,
  paperWidth,
  onSelectPaper,
  onPrintDriver,
  onPrintEscPos,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  dialogTitle: string;
  bannerMessage?: string | null;
  loadingRemote?: boolean;
  hasReceipt: boolean;
  paperWidth: ThermalPaperWidth;
  onSelectPaper: (width: ThermalPaperWidth) => void;
  onPrintDriver: () => void;
  onPrintEscPos: () => Uint8Array | null;
  children: React.ReactNode;
}) {
  const [baudRate, setBaudRate] = useState<ThermalBaudRate>(9600);
  const [hardwareSummary, setHardwareSummary] = useState(() => getConnectedPrinterSummary());
  const [hwBusy, setHwBusy] = useState(false);
  const [hwError, setHwError] = useState<string | null>(null);
  const hwSupport = useMemo(() => getThermalHardwareSupport(), []);

  async function handleConnectSerial() {
    setHwBusy(true);
    setHwError(null);
    const res = await connectDesktopSerialPrinter(baudRate);
    setHardwareSummary(getConnectedPrinterSummary());
    setHwBusy(false);
    if (!res.ok) {
      setHwError(res.error);
      toast.error(res.error);
      return;
    }
    toast.success(`Terhubung ke ${res.label}`);
  }

  async function handleConnectUsb() {
    setHwBusy(true);
    setHwError(null);
    const res = await connectDesktopUsbPrinter();
    setHardwareSummary(getConnectedPrinterSummary());
    setHwBusy(false);
    if (!res.ok) {
      setHwError(res.error);
      toast.error(res.error);
      return;
    }
    toast.success(`Terhubung ke ${res.label}`);
  }

  async function handleDisconnectPrinter() {
    setHwBusy(true);
    await disconnectDesktopThermalPrinter();
    setHardwareSummary(getConnectedPrinterSummary());
    setHwBusy(false);
    setHwError(null);
    toast.success('Koneksi langsung printer thermal diputuskan.');
  }

  async function handleSendEscPos() {
    const bytes = onPrintEscPos();
    if (!bytes) return;
    setHwBusy(true);
    setHwError(null);
    const res = await sendEscPosBytesToDesktopPrinter(bytes, baudRate);
    setHwBusy(false);
    if (!res.ok) {
      setHwError(res.error);
      toast.error(res.error);
      return;
    }
    toast.success('Struk berhasil dikirim ke mesin printer thermal!');
  }

  async function handleTestEscPos() {
    setHwBusy(true);
    setHwError(null);
    const bytes = formatEscPosTestPrint(paperWidth);
    const res = await sendEscPosBytesToDesktopPrinter(bytes, baudRate);
    setHwBusy(false);
    if (!res.ok) {
      setHwError(res.error);
      toast.error(res.error);
      return;
    }
    toast.success('Tes print berhasil dikirim ke mesin thermal!');
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Printer className="h-5 w-5 text-blue-600" />
            {dialogTitle}
          </DialogTitle>
          <DialogDescription>
            Format struk kasir ukuran kecil (`58mm` / `80mm`) untuk desktop thermal printer.
          </DialogDescription>
        </DialogHeader>

        {bannerMessage ? (
          <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-900">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            <span>{bannerMessage} Struk siap langsung dicetak.</span>
          </div>
        ) : null}

        {hasReceipt ? (
          <div className="space-y-4">
            {/* Pengaturan Ukuran Kertas & Tombol Cetak Utama */}
            <div className="space-y-3 rounded-xl border border-blue-100 bg-blue-50/40 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                  <Settings2 className="h-3.5 w-3.5 text-blue-600" />
                  <span>Ukuran Kertas Struk:</span>
                </div>
                <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
                  <button
                    type="button"
                    onClick={() => onSelectPaper(58)}
                    className={cn(
                      'rounded-md px-3 py-1 text-xs font-bold transition-colors',
                      paperWidth === 58
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-600 hover:bg-slate-100',
                    )}
                  >
                    58mm (Kecil)
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectPaper(80)}
                    className={cn(
                      'rounded-md px-3 py-1 text-xs font-bold transition-colors',
                      paperWidth === 80
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-600 hover:bg-slate-100',
                    )}
                  >
                    80mm (Lebar)
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  onClick={onPrintDriver}
                  disabled={loadingRemote}
                  className="flex-1 bg-blue-600 font-bold text-white hover:bg-blue-700"
                >
                  <Printer className="mr-2 h-4 w-4" />
                  Cetak Struk (Printer Desktop)
                </Button>

                {hardwareSummary.kind ? (
                  <Button
                    type="button"
                    onClick={() => void handleSendEscPos()}
                    disabled={hwBusy || loadingRemote}
                    className="flex-1 bg-emerald-600 font-bold text-white hover:bg-emerald-700"
                  >
                    <Sparkles className="mr-2 h-4 w-4" />
                    {hwBusy ? 'Mengirim...' : 'Cetak Langsung Mesin (ESC/POS)'}
                  </Button>
                ) : null}
              </div>

              <p className="text-[11px] leading-relaxed text-slate-600">
                Pada dialog cetak Windows/Desktop, pilih nama mesin printer struk Anda (mis.{' '}
                <strong>POS-58 / Epson / Xprinter</strong>) lalu atur margin <strong>None</strong>.
              </p>
            </div>

            {/* Koneksi Langsung Hardware Mesin Thermal Desktop (USB / Serial COM) */}
            <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold text-slate-800">
                    Koneksi Langsung Mesin Thermal (USB / Serial COM)
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {hardwareSummary.kind
                      ? `Terhubung: ${hardwareSummary.label}`
                      : 'Opsional: sambungkan langsung ke port mesin ESC/POS tanpa dialog cetak Windows.'}
                  </p>
                </div>

                {hardwareSummary.kind ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
                    Siap ESC/POS
                  </span>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {hardwareSummary.kind ? (
                  <>
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      onClick={() => void handleTestEscPos()}
                      disabled={hwBusy}
                    >
                      Tes Print Mesin
                    </Button>
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      className="border-rose-200 text-rose-700 hover:bg-rose-50"
                      onClick={() => void handleDisconnectPrinter()}
                      disabled={hwBusy}
                    >
                      <Unplug className="mr-1 h-3.5 w-3.5" />
                      Putuskan Mesin
                    </Button>
                  </>
                ) : (
                  <>
                    <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-600">
                      <span>Baud:</span>
                      <select
                        value={baudRate}
                        onChange={(e) => setBaudRate(Number(e.target.value) as ThermalBaudRate)}
                        className="h-7 rounded-md border border-slate-200 bg-white px-1.5 font-mono text-[11px]"
                      >
                        <option value={9600}>9600</option>
                        <option value={19200}>19200</option>
                        <option value={38400}>38400</option>
                        <option value={115200}>115200</option>
                      </select>
                    </label>

                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      onClick={() => void handleConnectSerial()}
                      disabled={hwBusy || !hwSupport.serialSupported}
                    >
                      <Cable className="mr-1 h-3.5 w-3.5" />
                      Hubungkan Serial / COM
                    </Button>

                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      onClick={() => void handleConnectUsb()}
                      disabled={hwBusy || !hwSupport.usbSupported}
                    >
                      <Usb className="mr-1 h-3.5 w-3.5" />
                      Hubungkan USB Printer
                    </Button>
                  </>
                )}
              </div>

              {hwError ? <p className="text-[11px] font-medium text-rose-700">{hwError}</p> : null}
            </div>

            {/* Pratinjau Struk Kertas Kecil */}
            <div className="rounded-xl border border-slate-200 bg-slate-100/90 p-4">
              <p className="mb-2 text-center text-[11px] font-semibold text-slate-500">
                Pratinjau Kertas Thermal {paperWidth}mm {loadingRemote ? '(memuat detail...)' : ''}
              </p>
              <div
                data-testid="thermal-receipt-preview"
                className={cn(
                  'sob7-keep-light mx-auto rounded-lg border border-slate-300 bg-white p-3 font-mono text-[11px] leading-snug text-black shadow-sm',
                  paperWidth === 58 ? 'max-w-[235px]' : 'max-w-[310px]',
                )}
              >
                {children}
              </div>
            </div>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

export function ThermalReceiptDialog({
  open,
  onOpenChange,
  booking,
  initialPayments,
  venueName,
  venueAddress,
  whatsappNumber,
  cashierName,
  justPaidMessage,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  booking: AdminBookingItem | null;
  initialPayments?: ReceiptSourcePayment[];
  venueName?: string;
  venueAddress?: string;
  whatsappNumber?: string;
  cashierName?: string | null;
  justPaidMessage?: string | null;
}) {
  const [paperWidth, setPaperWidth] = useState<ThermalPaperWidth>(() =>
    getSavedThermalPaperWidth(),
  );
  const [remoteState, setRemoteState] = useState<{
    code: string;
    data: ReceiptApiResponse | null;
  } | null>(null);

  useEffect(() => {
    if (!open || !booking?.code) return;
    let cancelled = false;
    const code = booking.code;

    void fetch(`/api/admin/bookings/${encodeURIComponent(code)}/receipt`, {
      cache: 'no-store',
    })
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as ReceiptApiResponse;
      })
      .then((json) => {
        if (!cancelled) {
          setRemoteState({ code, data: json });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setRemoteState({ code, data: null });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [open, booking?.code]);

  const remoteData = booking?.code && remoteState?.code === booking.code ? remoteState.data : null;
  const loadingRemote = Boolean(open && booking?.code && remoteState?.code !== booking.code);
  const activeBooking = remoteData?.booking ?? booking;

  const receipt = useMemo(() => {
    if (!activeBooking) return null;
    return buildThermalReceiptData({
      booking: activeBooking,
      payments: remoteData?.payments ?? initialPayments ?? [],
      venueName: remoteData?.venueName ?? venueName ?? 'SOB.7 Mini Soccer',
      venueAddress:
        remoteData?.venueAddress ?? venueAddress ?? 'Jl. Neglasari, Kec. Kadungora, Garut',
      venuePhone: remoteData?.whatsappNumber ?? whatsappNumber ?? '6285284661686',
      cashierName: remoteData?.cashierName ?? cashierName ?? null,
    });
  }, [
    activeBooking,
    remoteData,
    initialPayments,
    venueName,
    venueAddress,
    whatsappNumber,
    cashierName,
  ]);

  function handleSelectPaper(width: ThermalPaperWidth) {
    setPaperWidth(width);
    saveThermalPaperWidth(width);
  }

  function handlePrintDriver() {
    if (!receipt) return;
    const ok = printThermalReceiptViaDriver(receipt, paperWidth);
    if (!ok) {
      toast.error('Popup/dialog cetak diblokir browser. Izinkan popup untuk mencetak struk.');
      return;
    }
    toast.success(`Membuka dialog cetak thermal ${paperWidth}mm...`);
  }

  return (
    <ThermalPrinterDialogShell
      open={open}
      onOpenChange={onOpenChange}
      dialogTitle={`Cetak Struk Thermal (${receipt?.bookingCode ?? '-'})`}
      bannerMessage={justPaidMessage}
      loadingRemote={loadingRemote}
      hasReceipt={Boolean(receipt)}
      paperWidth={paperWidth}
      onSelectPaper={handleSelectPaper}
      onPrintDriver={handlePrintDriver}
      onPrintEscPos={() => (receipt ? formatEscPosReceipt(receipt, paperWidth) : null)}
    >
      {receipt ? (
        <>
          <div className="text-center">
            <p className="text-xs font-black tracking-wide uppercase">{receipt.venueName}</p>
            <p className="text-[10px]">{receipt.venueAddress}</p>
            <p className="text-[10px]">WA/Telp: {receipt.venuePhone}</p>
            <p className="mt-1 font-bold">STRUK PEMBAYARAN LOKET</p>
          </div>

          <div className="my-2 border-t border-dashed border-black" />

          <div className="space-y-0.5">
            <div className="flex justify-between gap-2">
              <span>Kode Booking</span>
              <span className="font-bold">{receipt.bookingCode}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span>Waktu Cetak</span>
              <span className="text-right">{receipt.printedAtLabel}</span>
            </div>
            {receipt.cashierName ? (
              <div className="flex justify-between gap-2">
                <span>Kasir</span>
                <span className="text-right">{receipt.cashierName}</span>
              </div>
            ) : null}
            <div className="flex justify-between gap-2">
              <span>Pelanggan</span>
              <span className="text-right">{receipt.customerName}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span>No. HP</span>
              <span>{receipt.customerPhone}</span>
            </div>
          </div>

          <div className="my-2 border-t border-dashed border-black" />

          <div className="space-y-0.5">
            <div className="flex justify-between gap-2">
              <span>Tgl Main</span>
              <span className="text-right">{receipt.scheduleDateLabel}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span>Jam Main</span>
              <span className="font-bold">{receipt.scheduleTimeLabel}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span>Sumber</span>
              <span>{receipt.sourceLabel}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span>Status</span>
              <span className="font-bold">{receipt.bookingStatusLabel}</span>
            </div>
          </div>

          <div className="my-2 border-t border-dashed border-black" />

          <p className="mb-1 font-bold">RINCIAN PEMBAYARAN</p>
          <div className="space-y-1">
            {receipt.paymentLines.length === 0 ? (
              <div className="flex justify-between gap-2">
                <span>Belum ada bayar</span>
                <span>Rp 0</span>
              </div>
            ) : (
              receipt.paymentLines.map((line) => (
                <div key={line.id}>
                  <div className="flex justify-between gap-2 font-bold">
                    <span>{line.label}</span>
                    <span>{formatIdr(line.amount)}</span>
                  </div>
                  <p className="text-[10px]">
                    {line.methodLabel} · {line.paidAtLabel}
                  </p>
                </div>
              ))
            )}
          </div>

          <div className="my-2 border-t border-dashed border-black" />

          <div className="space-y-0.5">
            <div className="flex justify-between gap-2">
              <span>Total Biaya</span>
              <span>{formatIdr(receipt.totalAmount)}</span>
            </div>
            <div className="flex justify-between gap-2 font-bold">
              <span>Total Dibayar</span>
              <span>{formatIdr(receipt.paidAmount)}</span>
            </div>
            <div className="flex justify-between gap-2 font-bold">
              <span>Sisa Tagihan</span>
              <span>{formatIdr(receipt.remainingAmount)}</span>
            </div>
          </div>

          <div className="my-2 border-2 border-black py-1 text-center font-black tracking-wider">
            {receipt.isPaidInFull ? '*** LUNAS ***' : '*** BELUM LUNAS / DP ***'}
          </div>

          <div className="border border-dashed border-black py-1 text-center text-xs font-black tracking-widest">
            {receipt.bookingCode}
          </div>

          <p className="mt-2 text-center text-[10px]">
            Simpan struk ini sebagai bukti pembayaran resmi di arena.
          </p>
        </>
      ) : null}
    </ThermalPrinterDialogShell>
  );
}

export function CanteenThermalReceiptDialog({
  open,
  onOpenChange,
  sale,
  venueName,
  venueAddress,
  whatsappNumber,
  justPaidMessage,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sale: CanteenSaleRecord | null;
  venueName?: string;
  venueAddress?: string;
  whatsappNumber?: string;
  justPaidMessage?: string | null;
}) {
  const [paperWidth, setPaperWidth] = useState<ThermalPaperWidth>(() =>
    getSavedThermalPaperWidth(),
  );

  const receipt = useMemo(() => {
    if (!sale) return null;
    return buildCanteenThermalReceiptData({
      sale,
      venueName: venueName ?? 'SOB.7 Mini Soccer',
      venueAddress: venueAddress ?? 'Jl. Neglasari, Kec. Kadungora, Garut',
      venuePhone: whatsappNumber ?? '6285284661686',
    });
  }, [sale, venueName, venueAddress, whatsappNumber]);

  function handleSelectPaper(width: ThermalPaperWidth) {
    setPaperWidth(width);
    saveThermalPaperWidth(width);
  }

  function handlePrintDriver() {
    if (!receipt) return;
    const ok = printCanteenThermalReceiptViaDriver(receipt, paperWidth);
    if (!ok) {
      toast.error('Popup/dialog cetak diblokir browser. Izinkan popup untuk mencetak struk.');
      return;
    }
    toast.success(`Membuka dialog cetak struk kantin ${paperWidth}mm...`);
  }

  return (
    <ThermalPrinterDialogShell
      open={open}
      onOpenChange={onOpenChange}
      dialogTitle={`Cetak Struk Kantin (${receipt?.receiptCode ?? '-'})`}
      bannerMessage={justPaidMessage}
      hasReceipt={Boolean(receipt)}
      paperWidth={paperWidth}
      onSelectPaper={handleSelectPaper}
      onPrintDriver={handlePrintDriver}
      onPrintEscPos={() => (receipt ? formatCanteenEscPosReceipt(receipt, paperWidth) : null)}
    >
      {receipt ? (
        <>
          <div className="text-center">
            <p className="text-xs font-black tracking-wide uppercase">{receipt.venueName}</p>
            <p className="text-[10px]">{receipt.venueAddress}</p>
            <p className="text-[10px]">WA/Telp: {receipt.venuePhone}</p>
            <p className="mt-1 font-bold">STRUK PEMBELIAN KANTIN</p>
          </div>

          <div className="my-2 border-t border-dashed border-black" />

          <div className="space-y-0.5">
            <div className="flex justify-between gap-2">
              <span>Kode Struk</span>
              <span className="font-bold">{receipt.receiptCode}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span>Waktu</span>
              <span className="text-right">{receipt.saleDateLabel}</span>
            </div>
            {receipt.cashierName ? (
              <div className="flex justify-between gap-2">
                <span>Kasir</span>
                <span className="text-right">{receipt.cashierName}</span>
              </div>
            ) : null}
            <div className="flex justify-between gap-2">
              <span>Pelanggan</span>
              <span className="text-right font-bold">{receipt.customerName}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span>Metode</span>
              <span className="text-right">{receipt.paymentMethodLabel}</span>
            </div>
          </div>

          <div className="my-2 border-t border-dashed border-black" />

          <p className="mb-1 font-bold">RINCIAN BELANJA</p>
          <div className="space-y-1">
            {receipt.items.map((line) => (
              <div key={line.id}>
                <div className="flex justify-between gap-2 font-bold">
                  <span>{line.itemName}</span>
                  <span>{formatIdr(line.subtotal)}</span>
                </div>
                <p className="text-[10px]">
                  {line.quantity} {line.unit} x {formatIdr(line.unitPrice)}
                </p>
              </div>
            ))}
          </div>

          {receipt.notes ? (
            <p className="mt-1.5 text-[10px]">Catatan: {receipt.notes}</p>
          ) : null}

          <div className="my-2 border-t border-dashed border-black" />

          <div className="space-y-0.5">
            <div className="flex justify-between gap-2 font-bold">
              <span>Total Belanja</span>
              <span>{formatIdr(receipt.totalAmount)}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span>Dibayar</span>
              <span>{formatIdr(receipt.paidAmount)}</span>
            </div>
            <div className="flex justify-between gap-2 font-bold">
              <span>Kembalian</span>
              <span>{formatIdr(receipt.changeAmount)}</span>
            </div>
          </div>

          <div className="my-2 border-2 border-black py-1 text-center font-black tracking-wider">
            *** LUNAS ***
          </div>

          <div className="border border-dashed border-black py-1 text-center text-xs font-black tracking-widest">
            {receipt.receiptCode}
          </div>

          <p className="mt-2 text-center text-[10px]">
            Terima kasih telah berbelanja di Kantin {receipt.venueName}!
          </p>
        </>
      ) : null}
    </ThermalPrinterDialogShell>
  );
}
