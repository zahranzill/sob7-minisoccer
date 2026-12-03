'use client';

import { useMemo, useState } from 'react';
import Image from 'next/image';
import { Check, Copy, QrCode, Smartphone } from 'lucide-react';
import { toast } from 'sonner';
import { buildDeterministicQrMatrix } from '@/lib/qr-matrix';

export function QrisQrVisual({
  providerRef,
  bookingCode,
  amountLabel,
}: {
  providerRef: string;
  bookingCode: string;
  amountLabel: string;
}) {
  const [copiedRef, setCopiedRef] = useState(false);

  const matrix = useMemo(
    () => buildDeterministicQrMatrix(`QRIS|SOB7|${bookingCode}|${providerRef}|${amountLabel}`),
    [bookingCode, providerRef, amountLabel],
  );

  async function handleCopyRef() {
    if (typeof navigator === 'undefined' || !navigator.clipboard) return;
    await navigator.clipboard.writeText(providerRef);
    setCopiedRef(true);
    toast.success('Kode referensi QRIS disalin!');
    setTimeout(() => setCopiedRef(false), 2000);
  }

  const size = matrix.length;

  return (
    <div className="overflow-hidden rounded-2xl border border-blue-200/80 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 bg-gradient-to-r from-[#020817] via-[#0a1d56] to-[#1d4ed8] px-4 py-3 text-white sm:px-5 sm:py-3.5">
        <div className="flex items-center gap-2">
          <span className="inline-flex size-7 items-center justify-center rounded-lg bg-white p-1 shadow-xs sm:size-8">
            <Image
              src="/images/sob7-brand-icon.png"
              alt="SOB.7"
              width={24}
              height={24}
              className="h-full w-full object-contain"
            />
          </span>
          <span className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-2 py-0.5 text-[11px] font-black tracking-wider text-white sm:gap-1.5 sm:px-2.5 sm:py-1 sm:text-xs">
            <QrCode className="size-3 text-sky-300 sm:size-3.5" />
            QRIS
          </span>
          <span className="hidden text-xs font-bold text-blue-100 sm:inline">
            Quick Response Code Indonesian Standard
          </span>
        </div>
        <span className="rounded-full border border-emerald-400/35 bg-emerald-500/20 px-2.5 py-0.5 text-[10px] font-bold text-emerald-200 sm:text-[11px]">
          Tanpa Virtual Account
        </span>
      </div>

      <div className="sob7-pitch-grid p-4 sm:p-5">
        <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start sm:gap-5">
          <div className="relative w-full max-w-[232px] shrink-0 rounded-2xl border-2 border-slate-900 bg-white p-3.5 text-center shadow-md sm:w-auto sm:max-w-none sm:p-4">
            <p className="font-display text-xs font-black tracking-wider text-slate-900">
              SOB.7 MINI SOCCER
            </p>
            <p className="mb-2 text-[10px] font-medium text-slate-500 sm:mb-2.5">
              NMID: ID1026000007777
            </p>
            <div className="relative mx-auto h-40 w-40 rounded-xl border border-slate-200 bg-white p-2 sm:h-44 sm:w-44 sm:p-2.5">
              {/* Viewfinder corner brackets */}
              <span className="pointer-events-none absolute left-1.5 top-1.5 h-3 w-3 rounded-tl border-l-2 border-t-2 border-blue-600" />
              <span className="pointer-events-none absolute right-1.5 top-1.5 h-3 w-3 rounded-tr border-r-2 border-t-2 border-blue-600" />
              <span className="pointer-events-none absolute bottom-1.5 left-1.5 h-3 w-3 rounded-bl border-b-2 border-l-2 border-blue-600" />
              <span className="pointer-events-none absolute bottom-1.5 right-1.5 h-3 w-3 rounded-br border-b-2 border-r-2 border-blue-600" />
              <svg
                viewBox={`0 0 ${size} ${size}`}
                className="h-full w-full"
                role="img"
                aria-label={`Kode QRIS pembayaran booking ${bookingCode}`}
              >
                <rect x="0" y="0" width={size} height={size} fill="#ffffff" />
                {matrix.map((row, r) =>
                  row.map((filled, c) =>
                    filled ? (
                      <rect
                        key={`${r}-${c}`}
                        x={c}
                        y={r}
                        width="1"
                        height="1"
                        fill="#0f172a"
                        rx="0.12"
                      />
                    ) : null,
                  ),
                )}
              </svg>
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-blue-200 bg-white p-1 shadow-sm">
                  <Image
                    src="/images/sob7-brand-icon.png"
                    alt="SOB.7"
                    width={24}
                    height={24}
                    className="h-full w-full object-contain"
                  />
                </span>
              </div>
            </div>
            <p className="mt-2.5 font-display text-sm font-black text-blue-800">{amountLabel}</p>
          </div>

          <div className="flex-1 space-y-3 text-sm">
            <div className="rounded-xl border border-blue-100 bg-blue-50/85 p-3.5 text-xs leading-relaxed text-blue-950">
              <p className="flex items-center gap-1.5 font-bold text-blue-900">
                <Smartphone className="size-4 text-blue-600" />
                Cara Membayar via QRIS
              </p>
              <ol className="mt-2 list-decimal space-y-1 pl-4 text-blue-900/90">
                <li>
                  Buka aplikasi e-wallet (GoPay, OVO, DANA, ShopeePay) atau mobile banking Anda.
                </li>
                <li>
                  Pilih menu <strong>Scan QRIS</strong> lalu arahkan ke kode QR di samping.
                </li>
                <li>
                  Pastikan nama merchant tertera <strong>SOB.7 MINI SOCCER</strong> dan nominal
                  sesuai.
                </li>
                <li>
                  Konfirmasi pembayaran; status booking otomatis terkonfirmasi dalam beberapa detik.
                </li>
              </ol>
              <div className="mt-2.5 flex flex-wrap gap-1.5 pt-1">
                {['GoPay', 'OVO', 'DANA', 'ShopeePay', 'Mobile Banking'].map((wallet) => (
                  <span
                    key={wallet}
                    className="rounded-md border border-blue-200/80 bg-white px-2 py-0.5 text-[10px] font-bold text-blue-800"
                  >
                    {wallet}
                  </span>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs shadow-2xs">
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-medium text-slate-500">Referensi QRIS</p>
                <p className="break-all font-mono text-[11px] font-bold text-slate-900 sm:text-xs">
                  {providerRef}
                </p>
              </div>
              <button
                type="button"
                onClick={handleCopyRef}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-blue-50 hover:text-blue-700"
              >
                {copiedRef ? (
                  <Check className="size-3.5 text-emerald-600" />
                ) : (
                  <Copy className="size-3.5" />
                )}
                {copiedRef ? 'Tersalin' : 'Salin Kode'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
