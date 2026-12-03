'use client';

import { useState } from 'react';
import { Printer } from 'lucide-react';
import type { AdminBookingItem } from '@/modules/admin/booking-service';
import { Button } from '@/components/ui/button';
import { ThermalReceiptDialog } from './thermal-receipt-dialog';

export function QuickThermalReceiptButton({
  booking,
  label = 'Struk',
  size = 'sm',
  variant = 'outline',
  className,
}: {
  booking: AdminBookingItem;
  label?: string;
  size?: 'xs' | 'sm' | 'default';
  variant?: 'outline' | 'default' | 'secondary';
  className?: string;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button
        type="button"
        size={size}
        variant={variant}
        onClick={() => setOpen(true)}
        className={className}
      >
        <Printer className="mr-1.5 h-3.5 w-3.5" />
        {label}
      </Button>
      {open ? <ThermalReceiptDialog open={open} onOpenChange={setOpen} booking={booking} /> : null}
    </>
  );
}
