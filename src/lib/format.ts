export function formatIdr(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatJakartaDate(iso: string): string {
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date(iso));
}

export function formatJakartaSchedule(startIso: string, endIso: string): string {
  if (!startIso || !endIso) return '-';
  const start = new Date(startIso);
  const end = new Date(endIso);
  const datePart = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(start);
  const timeFmt = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  return `${datePart} · ${timeFmt.format(start)}–${timeFmt.format(end)} WIB`;
}

export function formatJakartaTimeRange(startIso: string, endIso: string): string {
  if (!startIso || !endIso) return '-';
  const timeFmt = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  return `${timeFmt.format(new Date(startIso))}–${timeFmt.format(new Date(endIso))} WIB`;
}

export function addIsoDays(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d! + days));
  const yyyy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function isoToLocalDate(isoDate: string): Date {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(y!, m! - 1, d!);
}

export function localDateToIso(dt: Date): string {
  const yyyy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

/** Mengambil alasan blokir Admin (blackout) secara murni dari field atau pesan slot. */
export function extractBlackoutReason(
  reason?: string | null,
  blackoutReason?: string | null,
): string | undefined {
  const direct = blackoutReason?.trim();
  if (direct) return direct;
  if (!reason) return undefined;
  const prefix = 'Slot sedang diblokir:';
  if (reason.startsWith(prefix)) {
    const extracted = reason.slice(prefix.length).trim();
    return extracted || undefined;
  }
  return undefined;
}

export function formatJakartaDateTime(iso: string | null): string {
  if (!iso) return '-';
  return `${new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(iso))} WIB`;
}

/** Format jam bulat seperti 22 -> "22:00", 24 -> "24:00", 25 -> "01:00". */
export function formatClockHour(hour: number): string {
  if (hour === 24) return '24:00';
  const normalized = ((hour % 24) + 24) % 24;
  return `${String(normalized).padStart(2, '0')}:00`;
}

/** Format rentang jam main (mis. startHour=22, hours=3 -> "22:00 – 01:00"). */
export function formatClockRange(startHour: number, hours: number, separator = ' – '): string {
  return `${formatClockHour(startHour)}${separator}${formatClockHour(startHour + hours)}`;
}

/** Format rentang jam buka dan batas close order (slot mulai terakhir = closeHour - 1). */
export function getOperatingHoursRangeInfo(
  openTime: string,
  closeTime: string,
): {
  openLabel: string;
  closeOrderLabel: string;
  compactRange: string;
  fullLabel: string;
} {
  const openLabel = openTime.slice(0, 5);
  const openHour = Number(openTime.slice(0, 2));
  const closeHour = Number(closeTime.slice(0, 2));
  const closeOrderHour =
    Number.isInteger(closeHour) && Number.isInteger(openHour) && closeHour > openHour
      ? closeHour - 1
      : closeHour;
  const closeOrderLabel = `${String(closeOrderHour).padStart(2, '0')}:00`;
  const compactRange = `${openLabel} – ${closeOrderLabel}`;
  return {
    openLabel,
    closeOrderLabel,
    compactRange,
    fullLabel: `${compactRange} WIB (Close Order)`,
  };
}
