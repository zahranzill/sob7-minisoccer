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
  stacked?: boolean;
  className?: string;
  helperText?: string;
}

/**
 * Kartu QRIS Statis (BNI) dengan nominal tagihan otomatis (EMVCo Dinamis Tag 54 + CRC16).
 * Saat dipindai atau diunggah dari galeri di m-banking / e-wallet,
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
  stacked = false,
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
        'w-full min-w-0 overflow-hidden rounded-2xl border-2 border-indigo-200 bg-gradient-to-br from-white via-indigo-50/40 to-blue-50/50 shadow-sm',
        compact || stacked ? 'p-3.5' : 'p-3.5 sm:p-5',
        className,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-indigo-100 pb-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-xs">
            <QrCode className="size-4" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-xs font-extrabold uppercase tracking-wider text-indigo-950">
              QRIS {SOB7_QRIS_MERCHANT.name}
            </p>
            <p className="truncate font-mono text-[11px] font-semibold text-slate-600">
              NMID: {SOB7_QRIS_MERCHANT.nmid} · {SOB7_QRIS_MERCHANT.issuerBank}
            </p>
          </div>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
          <CheckCircle2 className="size-3" />
          Nominal Otomatis
        </span>
      </div>

      {qrisData ? (
        <div
          className={cn(
            'mt-3.5 grid min-w-0 items-center gap-3.5 sm:gap-4',
            stacked
              ? 'grid-cols-1'
              : compact
                ? 'grid-cols-1 sm:grid-cols-[172px_minmax(0,1fr)]'
                : 'grid-cols-1 sm:grid-cols-[208px_minmax(0,1fr)]',
          )}
        >
          <div className="mx-auto flex w-full max-w-[220px] flex-col items-center rounded-2xl border border-slate-200 bg-white p-2.5 shadow-xs sm:p-3">
            <div className="mb-1.5 flex w-full items-center justify-between text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
              <span>QRIS GPN</span>
              <span className="font-mono">{SOB7_QRIS_MERCHANT.terminalLabel}</span>
            </div>
            <svg
              role="img"
              aria-label={`Kode QRIS ${SOB7_QRIS_MERCHANT.name} nominal ${formatIdr(normalizedAmount)}`}
              viewBox={`0 0 ${qrisData.svg.viewBoxSize} ${qrisData.svg.viewBoxSize}`}
              shapeRendering="crispEdges"
              className={cn(
                compact || stacked ? 'h-36 w-36' : 'h-40 w-40 sm:h-44 sm:w-44',
                'block max-w-full bg-white',
              )}
            >
              <rect
                width={qrisData.svg.viewBoxSize}
                height={qrisData.svg.viewBoxSize}
                fill="#ffffff"
              />
              <path d={qrisData.svg.pathData} fill="#0f172a" />
            </svg>
            <p className="mt-1.5 text-center text-[10px] font-bold text-slate-600">
              Scan / Unggah di m-Banking &amp; e-Wallet
            </p>
          </div>

          <div className="min-w-0 space-y-2.5">
            <div
              className={cn(
                'rounded-xl border border-indigo-200/80 bg-white px-3.5 py-2.5 shadow-2xs',
                stacked ? 'text-center' : 'text-center sm:text-left',
              )}
            >
              <div
                className={cn(
                  'flex flex-wrap items-center gap-1.5',
                  stacked ? 'justify-center' : 'justify-center sm:justify-between',
                )}
              >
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
                className={cn(
                  'mt-1 font-display font-black tracking-tight text-indigo-950',
                  compact || stacked ? 'text-xl sm:text-2xl' : 'text-2xl',
                )}
              >
                {formatIdr(normalizedAmount)}
              </p>
              <p className="mt-1 text-[11px] leading-snug text-slate-600">
                Nominal otomatis tertanam di dalam QRIS tanpa perlu ketik manual.
              </p>
            </div>

            {showDownload ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={downloading}
                onClick={() => void handleDownload()}
                className="h-10 w-full rounded-xl border-indigo-300 bg-white font-bold text-indigo-800 hover:bg-indigo-50"
              >
                <Download className="mr-1.5 size-4" />
                {downloading ? 'Menyiapkan PNG...' : 'Unduh QRIS (PNG)'}
              </Button>
            ) : null}

            <p className="flex items-start gap-1.5 text-left text-[11px] leading-relaxed text-slate-600 sm:text-xs">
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
