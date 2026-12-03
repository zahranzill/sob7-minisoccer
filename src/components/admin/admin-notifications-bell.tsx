'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  Clock,
  CreditCard,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import { cn } from 'cn';
import { formatIdr, formatJakartaTimeRange } from '@/lib/format';
import type {
  AdminCheckinNotification,
  AdminNotificationsOverview,
} from '@/modules/admin/booking-service';
import { Button, buttonVariants } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';

function getKindMeta(kind: AdminCheckinNotification['kind']) {
  switch (kind) {
    case 'NEEDS_REVIEW':
      return {
        badge: 'Perlu Cek',
        badgeClass: 'bg-rose-100 text-rose-800 border-rose-200',
        icon: AlertTriangle,
      };
    case 'STARTING_SOON':
      return {
        badge: 'Siap Check-in',
        badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200',
        icon: UserCheck,
      };
    case 'NEW_BOOKING':
      return {
        badge: 'Baru',
        badgeClass: 'bg-blue-100 text-blue-800 border-blue-200',
        icon: Sparkles,
      };
    case 'PENDING_PAYMENT':
      return {
        badge: 'Menunggu Bayar',
        badgeClass: 'bg-amber-100 text-amber-800 border-amber-200',
        icon: Clock,
      };
    case 'UNPAID_BALANCE':
      return {
        badge: 'Sisa DP',
        badgeClass: 'bg-sky-100 text-sky-800 border-sky-200',
        icon: CreditCard,
      };
  }
}

const emptySubscribe = () => () => {};

export function AdminNotificationsBell() {
  const [open, setOpen] = useState(false);
  const seenCodesRef = useRef<Set<string> | null>(null);
  const isClient = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

  const { data } = useQuery<AdminNotificationsOverview>({
    queryKey: ['admin-notifications-bell'],
    queryFn: async () => {
      const res = await fetch('/api/admin/notifications', { cache: 'no-store' });
      if (!res.ok) {
        throw new Error('Gagal memuat notifikasi');
      }
      return (await res.json()) as AdminNotificationsOverview;
    },
    staleTime: 8_000,
    refetchInterval: 12_000,
    refetchIntervalInBackground: false,
  });

  useEffect(() => {
    const notifications = Array.isArray(data?.notifications) ? data.notifications : null;
    if (!notifications) return;
    const currentNew = notifications.filter((n) => n.kind === 'NEW_BOOKING');
    if (seenCodesRef.current === null) {
      seenCodesRef.current = new Set(notifications.map((n) => n.bookingCode));
      return;
    }
    const freshItems = currentNew.filter((n) => !seenCodesRef.current!.has(n.bookingCode));
    for (const item of freshItems) {
      toast.info(`Booking baru masuk: ${item.bookingCode} (${item.customerName})`, {
        id: `bell-new-${item.bookingCode}`,
        description: `${formatJakartaTimeRange(item.startAt, item.endAt)} — cek di Loket Check-in.`,
      });
    }
    seenCodesRef.current = new Set(notifications.map((n) => n.bookingCode));
  }, [data]);

  const count = isClient ? (data?.counts.totalAttention ?? 0) : 0;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-label="Notifikasi booking dan check-in"
            className="relative rounded-full border-blue-200 bg-white px-3 text-slate-700 hover:border-blue-300 hover:bg-blue-50"
          />
        }
      >
        <Bell className={cn('h-4 w-4', count > 0 ? 'text-blue-600' : 'text-slate-500')} />
        <span className="ml-1.5 hidden text-xs font-semibold sm:inline">Notifikasi</span>
        <AnimatePresence>
          {count > 0 && (
            <motion.span
              initial={{ scale: 0.5, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.5, opacity: 0 }}
              className="ml-1.5 inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-rose-600 px-1.5 text-[11px] font-bold text-white shadow-xs"
            >
              {count > 99 ? '99+' : count}
            </motion.span>
          )}
        </AnimatePresence>
      </DialogTrigger>

      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-blue-600" />
            Notifikasi Booking &amp; Check-in
          </DialogTitle>
          <DialogDescription>
            Daftar pemesanan baru, jadwal yang hampir mulai, dan sisa pembayaran yang perlu dicek.
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-[58vh] space-y-2.5 overflow-y-auto pr-1">
          {!data || data.notifications.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-sm text-slate-500">
              Semua jadwal dan pembayaran sudah terkendali. Belum ada notifikasi baru saat ini.
            </div>
          ) : (
            data.notifications.slice(0, 12).map((item) => {
              const meta = getKindMeta(item.kind);
              const Icon = meta.icon;
              return (
                <Link
                  key={item.id}
                  href={`/admin/checkin?q=${encodeURIComponent(item.bookingCode)}`}
                  onClick={() => setOpen(false)}
                  className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5 transition-all hover:border-blue-300 hover:bg-blue-50/40"
                >
                  <div className="flex items-start gap-3">
                    <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-700">
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-xs font-extrabold text-slate-900">
                          {item.bookingCode}
                        </span>
                        <span
                          className={cn(
                            'rounded-full border px-2 py-0.5 text-[10px] font-bold',
                            meta.badgeClass,
                          )}
                        >
                          {meta.badge}
                        </span>
                      </div>
                      <p className="text-xs font-semibold text-slate-800">
                        {item.title} · {item.customerName}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {formatJakartaTimeRange(item.startAt, item.endAt)}
                        {item.remainingAmount > 0
                          ? ` · Sisa ${formatIdr(item.remainingAmount)}`
                          : ''}
                      </p>
                    </div>
                  </div>
                  <ArrowRight className="mt-2 h-4 w-4 shrink-0 text-slate-400" />
                </Link>
              );
            })
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
          <Link
            href="/admin/checkin"
            onClick={() => setOpen(false)}
            className={buttonVariants({ size: 'sm' })}
          >
            Buka Loket Check-in
          </Link>
        </div>
      </DialogContent>
    </Dialog>
  );
}
