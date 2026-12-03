import { getBookingStatusMeta, getPaymentStatusMeta } from '@/lib/labels';
import { buildDeterministicQrMatrix } from '@/lib/qr-matrix';
import type { BookingPaymentOverview } from '@/modules/payment/service';

function formatIdr(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(amount);
}

function formatJakartaSchedule(startIso: string, endIso: string): string {
  const start = new Date(startIso);
  const end = new Date(endIso);
  const datePart = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    weekday: 'long',
    day: '2-digit',
    month: 'long',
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

function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number | { tl?: number; tr?: number; br?: number; bl?: number },
): void {
  const r =
    typeof radius === 'number'
      ? { tl: radius, tr: radius, br: radius, bl: radius }
      : { tl: 0, tr: 0, br: 0, bl: 0, ...radius };

  ctx.beginPath();
  ctx.moveTo(x + r.tl, y);
  ctx.lineTo(x + width - r.tr, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + r.tr);
  ctx.lineTo(x + width, y + height - r.br);
  ctx.quadraticCurveTo(x + width, y + height, x + width - r.br, y + height);
  ctx.lineTo(x + r.bl, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - r.bl);
  ctx.lineTo(x, y + r.tl);
  ctx.quadraticCurveTo(x, y, x + r.tl, y);
  ctx.closePath();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 2,
): string[] {
  const words = text.trim().split(/\s+/);
  if (words.length === 0) return [''];

  const lines: string[] = [];
  let current = words[0] ?? '';

  for (let i = 1; i < words.length; i += 1) {
    const word = words[i] ?? '';
    const candidate = `${current} ${word}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
      if (lines.length >= maxLines - 1) {
        const rest = words.slice(i).join(' ');
        current = rest;
        break;
      }
    }
  }
  lines.push(current);

  if (lines.length > maxLines) {
    return lines.slice(0, maxLines);
  }

  // Pastikan baris terakhir tidak melebihi batas lebar
  const lastIdx = lines.length - 1;
  let lastLine = lines[lastIdx] ?? '';
  if (ctx.measureText(lastLine).width > maxWidth) {
    while (lastLine.length > 3 && ctx.measureText(`${lastLine}…`).width > maxWidth) {
      lastLine = lastLine.slice(0, -1);
    }
    lines[lastIdx] = `${lastLine}…`;
  }

  return lines;
}

async function loadBrandLogo(src: string, timeoutMs = 800): Promise<HTMLImageElement | null> {
  if (typeof window === 'undefined' || typeof Image === 'undefined') {
    return null;
  }

  return new Promise((resolve) => {
    const img = new Image();
    if (/^https?:\/\//i.test(src)) {
      img.crossOrigin = 'anonymous';
    }
    const timer = window.setTimeout(() => {
      resolve(null);
    }, timeoutMs);

    img.onload = () => {
      window.clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = src;
  });
}

function getStatusPillPalette(status: BookingPaymentOverview['booking']['status']): {
  bg: string;
  text: string;
} {
  if (status === 'CONFIRMED' || status === 'CHECKED_IN' || status === 'COMPLETED') {
    return { bg: '#10b981', text: '#ffffff' };
  }
  if (status === 'PENDING_PAYMENT') {
    return { bg: '#f59e0b', text: '#0f172a' };
  }
  return { bg: '#64748b', text: '#ffffff' };
}

/**
 * Menggambar visual kartu E-Ticket SOB.7 Mini Soccer lengkap (logo, header, jadwal,
 * rincian pembayaran, stub kode check-in, dan QR Code) ke HTMLCanvasElement.
 */
export async function renderEticketCanvas(
  booking: BookingPaymentOverview['booking'],
  options?: { logoSrc?: string; skipImageFetch?: boolean },
): Promise<HTMLCanvasElement | null> {
  if (typeof document === 'undefined') return null;

  const canvas = document.createElement('canvas');
  const width = 1200;
  const height = 740;
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const logoImg = options?.skipImageFetch
    ? null
    : await loadBrandLogo(options?.logoSrc ?? '/images/sob7-brand-icon.png');

  // 1. Latar studio biru lembut agar bingkai kartu E-Ticket tampak jelas saat diunduh
  ctx.fillStyle = '#eff6ff';
  ctx.fillRect(0, 0, width, height);

  // 2. Kartu utama E-Ticket (putih bersih + border biru)
  const cardX = 36;
  const cardY = 32;
  const cardW = width - 72;
  const cardH = height - 64;
  const stubDividerX = 816;
  const headerH = 136;

  traceRoundedRect(ctx, cardX, cardY, cardW, cardH, 28);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#bfdbfe';
  ctx.stroke();

  // 3. Header E-Ticket biru tua -> biru cerah
  traceRoundedRect(ctx, cardX, cardY, cardW, headerH, { tl: 28, tr: 28 });
  if (typeof ctx.createLinearGradient === 'function') {
    const grad = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY + headerH);
    grad.addColorStop(0, '#020817');
    grad.addColorStop(0.45, '#0a1d56');
    grad.addColorStop(1, '#1d4ed8');
    ctx.fillStyle = grad;
  } else {
    ctx.fillStyle = '#0a1d56';
  }
  ctx.fill();

  // Kotak logo brand di kiri header
  traceRoundedRect(ctx, cardX + 36, cardY + 34, 68, 68, 16);
  ctx.fillStyle = '#ffffff';
  ctx.fill();

  if (logoImg) {
    try {
      ctx.drawImage(logoImg, cardX + 44, cardY + 42, 52, 52);
    } catch {
      ctx.fillStyle = '#1d4ed8';
      ctx.font = 'bold 22px sans-serif';
      ctx.fillText('S7', cardX + 55, cardY + 76);
    }
  } else {
    ctx.fillStyle = '#1d4ed8';
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText('SOB7', cardX + 41, cardY + 76);
  }

  // Judul arena & keterangan E-Ticket
  ctx.fillStyle = '#bae6fd';
  ctx.font = 'bold 15px sans-serif';
  ctx.fillText('E-TICKET RESMI · LAPANGAN MINI SOCCER', cardX + 124, cardY + 58);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 34px sans-serif';
  ctx.fillText('SOB.7 MINI SOCCER', cardX + 124, cardY + 100);

  // Pill Status Booking & Pembayaran di pojok kanan header
  const bookingMeta = getBookingStatusMeta(booking.status);
  const paymentMeta = getPaymentStatusMeta(booking.paymentStatus);
  const statusBadgeText = `${bookingMeta.label} · ${paymentMeta.label}`;
  const palette = getStatusPillPalette(booking.status);

  ctx.font = 'bold 16px sans-serif';
  const badgeTextW = ctx.measureText(statusBadgeText).width;
  const badgeW = Math.min(320, badgeTextW + 36);
  const badgeX = cardX + cardW - 36 - badgeW;
  const badgeY = cardY + 46;

  traceRoundedRect(ctx, badgeX, badgeY, badgeW, 44, 22);
  ctx.fillStyle = palette.bg;
  ctx.fill();

  ctx.fillStyle = palette.text;
  ctx.fillText(statusBadgeText, badgeX + 18, badgeY + 28);

  // 4. Garis sobekan tiket (perforasi) vertikal + lekukan setengah lingkaran
  ctx.save();
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 2;
  if (typeof ctx.setLineDash === 'function') {
    ctx.setLineDash([8, 8]);
  }
  ctx.beginPath();
  ctx.moveTo(stubDividerX, cardY + headerH + 14);
  ctx.lineTo(stubDividerX, cardY + cardH - 14);
  ctx.stroke();
  ctx.restore();

  // Lekukan setengah lingkaran di sisi atas & bawah garis pemisah
  for (const notchY of [cardY, cardY + cardH]) {
    ctx.beginPath();
    ctx.arc(stubDividerX, notchY, 16, 0, Math.PI * 2);
    ctx.fillStyle = '#eff6ff';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#bfdbfe';
    ctx.stroke();
  }

  // 5. Konten Utama Kiri (Pemesan, Jadwal, Rincian Pembayaran, Reminder)
  const leftX = cardX + 40;
  const leftContentW = stubDividerX - leftX - 36;
  let cursorY = cardY + headerH + 42;

  // Pemesan
  ctx.fillStyle = '#64748b';
  ctx.font = 'bold 14px sans-serif';
  ctx.fillText('NAMA PEMESAN / TIM', leftX, cursorY);
  cursorY += 32;

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 26px sans-serif';
  const customerLines = wrapTextLines(ctx, booking.customerName, leftContentW, 1);
  ctx.fillText(customerLines[0] ?? booking.customerName, leftX, cursorY);
  cursorY += 28;

  ctx.fillStyle = '#475569';
  ctx.font = '18px sans-serif';
  ctx.fillText(`WhatsApp / HP: ${booking.customerPhone}`, leftX, cursorY);
  cursorY += 44;

  // Jadwal Bermain
  ctx.fillStyle = '#64748b';
  ctx.font = 'bold 14px sans-serif';
  ctx.fillText('JADWAL BERMAIN (WIB)', leftX, cursorY);
  cursorY += 32;

  ctx.fillStyle = '#1d4ed8';
  ctx.font = 'bold 23px sans-serif';
  const scheduleStr = formatJakartaSchedule(booking.startAt, booking.endAt);
  const scheduleLines = wrapTextLines(ctx, scheduleStr, leftContentW, 2);
  for (const line of scheduleLines) {
    ctx.fillText(line, leftX, cursorY);
    cursorY += 30;
  }
  cursorY += 18;

  // 3 Kotak Ringkasan Tagihan
  const tileGap = 14;
  const tileW = Math.floor((leftContentW - tileGap * 2) / 3);
  const tileH = 92;
  const tiles: Array<{
    label: string;
    value: string;
    bg: string;
    border: string;
    labelColor: string;
    valueColor: string;
  }> = [
    {
      label: 'TOTAL TAGIHAN',
      value: formatIdr(booking.totalAmount),
      bg: '#f8fafc',
      border: '#e2e8f0',
      labelColor: '#64748b',
      valueColor: '#0f172a',
    },
    {
      label: 'SUDAH DIBAYAR',
      value: formatIdr(booking.paidAmount),
      bg: '#ecfdf5',
      border: '#a7f3d0',
      labelColor: '#047857',
      valueColor: '#065f46',
    },
    {
      label: booking.remainingAmount > 0 ? 'SISA PELUNASAN' : 'STATUS LUNAS',
      value: booking.remainingAmount > 0 ? formatIdr(booking.remainingAmount) : 'Rp0 (Lunas)',
      bg: booking.remainingAmount > 0 ? '#fffbeb' : '#eff6ff',
      border: booking.remainingAmount > 0 ? '#fde68a' : '#bfdbfe',
      labelColor: booking.remainingAmount > 0 ? '#b45309' : '#1d4ed8',
      valueColor: booking.remainingAmount > 0 ? '#92400e' : '#1e3a8a',
    },
  ];

  tiles.forEach((tile, idx) => {
    const tx = leftX + idx * (tileW + tileGap);
    traceRoundedRect(ctx, tx, cursorY, tileW, tileH, 16);
    ctx.fillStyle = tile.bg;
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = tile.border;
    ctx.stroke();

    ctx.fillStyle = tile.labelColor;
    ctx.font = 'bold 12px sans-serif';
    ctx.fillText(tile.label, tx + 16, cursorY + 30);

    ctx.fillStyle = tile.valueColor;
    ctx.font = 'bold 21px sans-serif';
    const valLines = wrapTextLines(ctx, tile.value, tileW - 32, 1);
    ctx.fillText(valLines[0] ?? tile.value, tx + 16, cursorY + 64);
  });

  cursorY += tileH + 28;

  // Box Pengingat Kedatangan di bawah
  const noticeH = 92;
  traceRoundedRect(ctx, leftX, cursorY, leftContentW, noticeH, 16);
  ctx.fillStyle = '#f0f9ff';
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = '#bae6fd';
  ctx.stroke();

  ctx.fillStyle = '#0369a1';
  ctx.font = 'bold 14px sans-serif';
  ctx.fillText('PENGINGAT CHECK-IN ARENA', leftX + 18, cursorY + 28);

  ctx.fillStyle = '#0c4a6e';
  ctx.font = '15px sans-serif';
  const noteLines = wrapTextLines(
    ctx,
    `Hadir 30 menit sebelum jam main dimulai untuk daftar ulang di meja kasir · Kebijakan ${booking.policyVersion}.`,
    leftContentW - 36,
    2,
  );
  noteLines.forEach((line, idx) => {
    ctx.fillText(line, leftX + 18, cursorY + 52 + idx * 22);
  });

  // 6. Stub E-Ticket Kanan: Kode Check-in + QR E-Ticket
  const stubX = stubDividerX + 28;
  const stubW = cardX + cardW - stubX - 28;
  const stubCenterX = stubX + stubW / 2;

  ctx.textAlign = 'center';
  ctx.fillStyle = '#64748b';
  ctx.font = 'bold 14px sans-serif';
  ctx.fillText('KODE CHECK-IN E-TICKET', stubCenterX, cardY + headerH + 44);

  ctx.fillStyle = '#1d4ed8';
  ctx.font = 'bold 42px monospace';
  ctx.fillText(booking.code, stubCenterX, cardY + headerH + 92);

  // Bingkai QR E-Ticket
  const qrBoxSize = 248;
  const qrBoxX = stubCenterX - qrBoxSize / 2;
  const qrBoxY = cardY + headerH + 116;

  traceRoundedRect(ctx, qrBoxX, qrBoxY, qrBoxSize, qrBoxSize, 20);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#cbd5e1';
  ctx.stroke();

  const matrix = buildDeterministicQrMatrix(`ETICKET|SOB7|${booking.code}|${booking.id}`);
  const qrPad = 20;
  const cellSize = (qrBoxSize - qrPad * 2) / matrix.length;
  ctx.fillStyle = '#020817';

  matrix.forEach((row, rIdx) => {
    row.forEach((active, cIdx) => {
      if (!active) return;
      ctx.fillRect(
        qrBoxX + qrPad + cIdx * cellSize,
        qrBoxY + qrPad + rIdx * cellSize,
        Math.ceil(cellSize),
        Math.ceil(cellSize),
      );
    });
  });

  // Emblem SOB.7 di tengah QR E-Ticket
  const emblemW = 62;
  const emblemH = 26;
  traceRoundedRect(
    ctx,
    stubCenterX - emblemW / 2,
    qrBoxY + qrBoxSize / 2 - emblemH / 2,
    emblemW,
    emblemH,
    7,
  );
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = '#bfdbfe';
  ctx.stroke();

  ctx.fillStyle = '#1d4ed8';
  ctx.font = 'bold 13px sans-serif';
  ctx.fillText('SOB.7', stubCenterX, qrBoxY + qrBoxSize / 2 + 5);

  ctx.fillStyle = '#475569';
  ctx.font = 'bold 14px sans-serif';
  ctx.fillText('Tunjukkan QR atau Kode Booking', stubCenterX, qrBoxY + qrBoxSize + 34);
  ctx.font = '13px sans-serif';
  ctx.fillStyle = '#64748b';
  ctx.fillText('kepada petugas kasir saat tiba', stubCenterX, qrBoxY + qrBoxSize + 56);
  ctx.textAlign = 'left';

  return canvas;
}

/**
 * Mengunduh gambar E-Ticket PNG secara andal via Blob URL (dengan fallback Data URL)
 * serta menempelkan element `<a>` sementara ke DOM agar bekerja di semua browser.
 */
export async function exportEticketPng(
  booking: BookingPaymentOverview['booking'],
  options?: { logoSrc?: string; skipImageFetch?: boolean },
): Promise<boolean> {
  const canvas = await renderEticketCanvas(booking, options);
  if (!canvas) return false;

  const filename = `e-ticket-sob7-${booking.code}.png`;

  const triggerDownload = (href: string, revokeAfter = false) => {
    const link = document.createElement('a');
    link.href = href;
    link.download = filename;
    link.rel = 'noopener';
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    link.remove();

    if (revokeAfter && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      window.setTimeout(() => URL.revokeObjectURL(href), 1500);
    }
  };

  if (
    typeof canvas.toBlob === 'function' &&
    typeof URL !== 'undefined' &&
    typeof URL.createObjectURL === 'function'
  ) {
    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((result) => resolve(result), 'image/png');
    });
    if (blob) {
      const objectUrl = URL.createObjectURL(blob);
      triggerDownload(objectUrl, true);
      return true;
    }
  }

  const dataUrl = canvas.toDataURL('image/png');
  triggerDownload(dataUrl, false);
  return true;
}
