'use client';

import { useMemo, useState } from 'react';
import { CheckCircle2, Download, QrCode, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { formatIdr } from '@/lib/format';
import {
  buildDynamicQrisPayload,
  buildQrisSvgModel,
  downloadQrisPng,
  SOB7_QRIS_MERCHANT,
} from '@/lib/qris';
import { Button } from '@/components/ui/button';

export interface QrisDynamicCardProps {
  amount: number;
  bookingCode?: string;
  customerName?: string;
  paymentLabel?: string;
  scheduleSummary?: string;
  showDownload?: boolean;
  compact?: boolean;
  className?: string;
  helperText?: string;
}

/**
 * Kartu QRIS Statis (BNI) dengan nominal tagihan otomatis (EMVCo Dinamis Tag 54 + CRC16).
 * Saat dipindai oleh m-banking atau e-wallet (BCA, BNI, BRI, Mandiri, GoPay, OVO, DANA, dll),
 * nominal pembayaran langsung terisi otomatis sesuai tagihan pelanggan.
 */
export function QrisDynamicCard({
  amount,
  bookingCode,
  customerName,
  paymentLabel = 'Tagihan Booking',
  scheduleSummary,
  showDownload = false,
  compact = false,
  className,
  helperText,
}: QrisDynamicCardProps) {
  const [downloading, setDownloading] = useState(false);

  const normalizedAmount = Math.round(Number.isFinite(amount) ? amount : 0);
  const qrisData = useMemo(() => {
    if (normalizedAmount <= 0) return null;
    try {
      const payload = buildDynamicQrisPayload(normalizedAmount);
      const svg = buildQrisSvgModel(payload, 2);
      return { payload, svg };
    } catch {
      return null;
    }
  }, [normalizedAmount]);

  async function handleDownload() {
    if (!qrisData || normalizedAmount <= 0) return;
    setDownloading(true);
    try {
      const fileName = await downloadQrisPng({
        amount: normalizedAmount,
        bookingCode,
        customerName,
        paymentLabel,
        scheduleSummary,
      });
      toast.success(`QRIS berhasil diunduh (${fileName})`);
    } catch {
      toast.error('Gagal membuat file PNG QRIS. Silakan coba lagi.');
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div
      className={cn(
        'rounded-2xl border-2 border-indigo-200 bg-gradient-to-br from-white via-indigo-50/40 to-blue-50/50 shadow-sm',
        compact ? 'p-3.5' : 'p-4 sm:p-5',
        className,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-indigo-100 pb-3">
        <div className="flex items-center gap-2">
          <span className="inline-flex size-8 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-xs">
            <QrCode className="size-4" />
          </span>
          <div>
            <p className="text-xs font-extrabold uppercase tracking-wider text-indigo-950">
              QRIS {SOB7_QRIS_MERCHANT.name}
            </p>
            <p className="font-mono text-[11px] font-semibold text-slate-600">
              NMID: {SOB7_QRIS_MERCHANT.nmid} · {SOB7_QRIS_MERCHANT.issuerBank}
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
          <CheckCircle2 className="size-3" />
          Nominal Otomatis
        </span>
      </div>

      {qrisData ? (
        <div
          className={cn(
            'mt-3.5 grid items-center gap-4',
            compact ? 'sm:grid-cols-[176px_minmax(0,1fr)]' : 'sm:grid-cols-[216px_minmax(0,1fr)]',
          )}
        >
          <div className="mx-auto flex flex-col items-center rounded-2xl border border-slate-200 bg-white p-3 shadow-xs">
            <div className="mb-1.5 flex w-full items-center justify-between text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
              <span>QRIS GPN</span>
              <span className="font-mono">{SOB7_QRIS_MERCHANT.terminalLabel}</span>
            </div>
            <svg
              role="img"
              aria-label={`Kode QRIS ${SOB7_QRIS_MERCHANT.name} nominal ${formatIdr(normalizedAmount)}`}
              viewBox={`0 0 ${qrisData.svg.viewBoxSize} ${qrisData.svg.viewBoxSize}`}
              shapeRendering="crispEdges"
              className={cn(compact ? 'h-36 w-36' : 'h-44 w-44', 'block bg-white')}
            >
              <rect
                width={qrisData.svg.viewBoxSize}
                height={qrisData.svg.viewBoxSize}
                fill="#ffffff"
              />
              <path d={qrisData.svg.pathData} fill="#0f172a" />
            </svg>
            <p className="mt-1.5 text-center text-[10px] font-bold text-slate-600">
              Scan pakai m-Banking / e-Wallet
            </p>
          </div>

          <div className="space-y-3">
            <div className="rounded-xl border border-indigo-200/80 bg-white px-3.5 py-3 shadow-2xs">
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  {paymentLabel}
                </p>
                {bookingCode ? (
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-bold text-slate-700">
                    {bookingCode}
                  </span>
                ) : null}
              </div>
              <p
                data-testid="qris-amount-display"
                className="mt-1 font-display text-2xl font-black tracking-tight text-indigo-950"
              >
                {formatIdr(normalizedAmount)}
              </p>
              <p className="mt-1 text-[11px] text-slate-600">
                Nominal ini sudah tertanam otomatis di dalam kode QRIS (tidak perlu ketik manual).
              </p>
            </div>

            {showDownload ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={downloading}
                onClick={() => void handleDownload()}
                className="w-full rounded-xl border-indigo-300 bg-white font-bold text-indigo-800 hover:bg-indigo-50"
              >
                <Download className="mr-1.5 size-4" />
                {downloading ? 'Menyiapkan PNG...' : 'Unduh QRIS (PNG)'}
              </Button>
            ) : null}

            <p className="flex items-start gap-1.5 text-xs text-slate-600">
              <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-emerald-600" />
              <span>
                {helperText ??
                  'Setelah berhasil bayar, simpan screenshot/struk bukti bayar agar Admin dapat memverifikasi mutasi masuk.'}
              </span>
            </p>
          </div>
        </div>
      ) : (
        <div className="mt-3 rounded-xl border border-dashed border-slate-300 bg-white px-4 py-5 text-center text-xs text-slate-500">
          Pilih jadwal dan nominal pembayaran terlebih dahulu untuk menghasilkan kode QRIS otomatis.
        </div>
      )}
    </div>
  );
}
