import QRCode from 'qrcode';
import { formatIdr } from '@/lib/format';

export const SOB7_QRIS_MERCHANT = {
  name: 'SOB 7 MINI SOCCER*',
  city: 'GARUT',
  nmid: 'ID1026663423626',
  issuerBank: 'BNI',
  terminalLabel: 'A01',
} as const;

/**
 * Payload EMVCo QRIS Statis resmi milik SOB 7 Mini Soccer (BNI, NMID ID1026663423626)
 * yang didekode langsung dari poster QRIS venue.
 */
export const SOB7_STATIC_QRIS_PAYLOAD =
  '00020101021126590013ID.CO.BNI.WWW011893600009150492962702096045068680303UKE51440014ID.CO.QRIS.WWW0215ID10266634236260303UKE5204794153033605802ID5918SOB 7 MINI SOCCER*6005GARUT61054415162070703A0163047A46';

export interface EmvTlvEntry {
  tag: string;
  value: string;
}

/**
 * Hitung CRC16-CCITT (init 0xFFFF, polinomial 0x1021) sesuai standar EMVCo QRIS tag 63.
 */
export function calculateCrc16Ccitt(input: string): string {
  let crc = 0xffff;
  for (let i = 0; i < input.length; i += 1) {
    crc ^= (input.charCodeAt(i) & 0xff) << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

/**
 * Parse string EMVCo TLV top-level (tag 2 digit + panjang 2 digit + nilai).
 */
export function parseEmvTlv(payload: string): EmvTlvEntry[] {
  const normalized = payload.trim();
  const entries: EmvTlvEntry[] = [];
  let cursor = 0;

  while (cursor < normalized.length) {
    if (cursor + 4 > normalized.length) {
      throw new Error('Format payload QRIS tidak lengkap.');
    }
    const tag = normalized.slice(cursor, cursor + 2);
    const lenStr = normalized.slice(cursor + 2, cursor + 4);
    const length = Number.parseInt(lenStr, 10);
    if (!Number.isInteger(length) || length < 0 || cursor + 4 + length > normalized.length) {
      throw new Error(`Panjang tag QRIS "${tag}" tidak valid.`);
    }
    const value = normalized.slice(cursor + 4, cursor + 4 + length);
    entries.push({ tag, value });
    cursor += 4 + length;
  }

  return entries;
}

function encodeEmvTlv(entries: EmvTlvEntry[]): string {
  return entries
    .map(({ tag, value }) => {
      const length = String(value.length).padStart(2, '0');
      return `${tag}${length}${value}`;
    })
    .join('');
}

/**
 * Verifikasi apakah checksum CRC16 tag 63 pada payload QRIS cocok.
 */
export function verifyQrisCrc(payload: string): boolean {
  const trimmed = payload.trim();
  if (trimmed.length < 8 || trimmed.slice(-8, -4) !== '6304') {
    return false;
  }
  const bodyWithTag = trimmed.slice(0, -4);
  const checksum = trimmed.slice(-4).toUpperCase();
  return calculateCrc16Ccitt(bodyWithTag) === checksum;
}

/**
 * Mengubah payload QRIS Statis menjadi QRIS dengan nominal tagihan otomatis (tag 01 = '12', tag 54 = nominal IDR, CRC16 dihitung ulang).
 */
export function buildDynamicQrisPayload(
  amountIdr: number,
  staticPayload: string = SOB7_STATIC_QRIS_PAYLOAD,
): string {
  const normalizedAmount = Math.round(amountIdr);
  if (!Number.isFinite(normalizedAmount) || normalizedAmount <= 0) {
    throw new Error('Nominal QRIS harus lebih besar dari Rp0.');
  }

  const parsed = parseEmvTlv(staticPayload);
  const resultEntries: EmvTlvEntry[] = [];
  let amountInserted = false;
  const amountStr = String(normalizedAmount);

  for (const entry of parsed) {
    if (entry.tag === '63' || entry.tag === '54') {
      continue;
    }
    if (entry.tag === '01') {
      resultEntries.push({ tag: '01', value: '12' });
      continue;
    }
    if (!amountInserted && Number(entry.tag) >= 58) {
      resultEntries.push({ tag: '54', value: amountStr });
      amountInserted = true;
    }
    resultEntries.push(entry);
    if (entry.tag === '53' && !amountInserted) {
      resultEntries.push({ tag: '54', value: amountStr });
      amountInserted = true;
    }
  }

  if (!amountInserted) {
    resultEntries.push({ tag: '54', value: amountStr });
  }

  const body = `${encodeEmvTlv(resultEntries)}6304`;
  const crc = calculateCrc16Ccitt(body);
  return `${body}${crc}`;
}

export interface QrisSvgModel {
  size: number;
  viewBoxSize: number;
  pathData: string;
}

/**
 * Menghasilkan data path SVG sinkron untuk kode QRIS standar ISO 18004
 * menggunakan pustaka `qrcode` (tanpa dependensi DOM/canvas saat render).
 */
export function buildQrisSvgModel(payload: string, margin = 2): QrisSvgModel {
  const qr = QRCode.create(payload, { errorCorrectionLevel: 'M' });
  const size = qr.modules.size;
  const parts: string[] = [];

  for (let row = 0; row < size; row += 1) {
    for (let col = 0; col < size; col += 1) {
      if (qr.modules.get(row, col)) {
        parts.push(`M${col + margin} ${row + margin}h1v1h-1z`);
      }
    }
  }

  return {
    size,
    viewBoxSize: size + margin * 2,
    pathData: parts.join(''),
  };
}

export async function generateQrisDataUrl(payload: string, width = 360): Promise<string> {
  return QRCode.toDataURL(payload, {
    errorCorrectionLevel: 'M',
    margin: 2,
    width,
    color: {
      dark: '#0f172a',
      light: '#ffffff',
    },
  });
}

export async function generateQrisSvg(payload: string): Promise<string> {
  return QRCode.toString(payload, {
    type: 'svg',
    errorCorrectionLevel: 'M',
    margin: 2,
    color: {
      dark: '#0f172a',
      light: '#ffffff',
    },
  });
}

export interface DownloadableQrisInput {
  amount: number;
  bookingCode?: string;
  customerName?: string;
  paymentLabel?: string;
  scheduleSummary?: string;
  staticPayload?: string;
}

/**
 * Merender kartu QRIS siap unduh (PNG 720x940 px) berisi identitas merchant, nominal tagihan,
 * kode booking (bila ada), serta QR Code EMVCo dinamis yang valid untuk dipindai m-banking/e-wallet.
 */
export async function renderQrisPosterCanvas(
  input: DownloadableQrisInput,
): Promise<HTMLCanvasElement> {
  const payload = buildDynamicQrisPayload(input.amount, input.staticPayload);
  const canvas = document.createElement('canvas');
  canvas.width = 720;
  canvas.height = 940;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context tidak tersedia.');
  }

  // Latar belakang putih bersih
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Header brand SOB 7 x QRIS
  const headerGrad = ctx.createLinearGradient(0, 0, canvas.width, 160);
  headerGrad.addColorStop(0, '#020817');
  headerGrad.addColorStop(0.6, '#0a1d56');
  headerGrad.addColorStop(1, '#1d4ed8');
  ctx.fillStyle = headerGrad;
  ctx.fillRect(0, 0, canvas.width, 164);

  ctx.fillStyle = '#93c5fd';
  ctx.font = 'bold 18px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('QRIS · QR CODE STANDAR PEMBAYARAN NASIONAL', canvas.width / 2, 44);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 34px sans-serif';
  ctx.fillText(SOB7_QRIS_MERCHANT.name, canvas.width / 2, 92);

  ctx.fillStyle = '#dbeafe';
  ctx.font = '600 18px monospace';
  ctx.fillText(
    `NMID : ${SOB7_QRIS_MERCHANT.nmid} · Bank ${SOB7_QRIS_MERCHANT.issuerBank}`,
    canvas.width / 2,
    130,
  );

  // Kotak info booking & nominal
  ctx.fillStyle = '#eff6ff';
  ctx.strokeStyle = '#bfdbfe';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(48, 190, canvas.width - 96, 136, 18);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#1e40af';
  ctx.font = 'bold 18px sans-serif';
  const topMetaParts = [
    input.paymentLabel ?? 'TAGIHAN BOOKING',
    input.bookingCode ? `KODE: ${input.bookingCode}` : null,
  ].filter(Boolean);
  ctx.fillText(topMetaParts.join(' · '), canvas.width / 2, 224);

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 46px sans-serif';
  ctx.fillText(formatIdr(Math.round(input.amount)), canvas.width / 2, 278);

  if (input.customerName || input.scheduleSummary) {
    ctx.fillStyle = '#475569';
    ctx.font = '600 16px sans-serif';
    const subParts = [input.customerName, input.scheduleSummary].filter(Boolean);
    ctx.fillText(subParts.join(' · ').slice(0, 62), canvas.width / 2, 310);
  }

  // QR Code Canvas
  const qrCanvas = document.createElement('canvas');
  await QRCode.toCanvas(qrCanvas, payload, {
    errorCorrectionLevel: 'M',
    margin: 2,
    width: 470,
    color: {
      dark: '#0f172a',
      light: '#ffffff',
    },
  });

  // Bingkai QR
  const qrBoxSize = 500;
  const qrBoxX = (canvas.width - qrBoxSize) / 2;
  const qrBoxY = 348;
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(qrBoxX, qrBoxY, qrBoxSize, qrBoxSize, 20);
  ctx.fill();
  ctx.stroke();

  ctx.drawImage(qrCanvas, (canvas.width - qrCanvas.width) / 2, qrBoxY + 15);

  // Footer catatan
  ctx.fillStyle = '#334155';
  ctx.font = 'bold 17px sans-serif';
  ctx.fillText('Nominal otomatis terisi saat dipindai aplikasi bank/e-wallet', canvas.width / 2, 886);
  ctx.fillStyle = '#64748b';
  ctx.font = '15px sans-serif';
  ctx.fillText('Simpan bukti transaksi setelah bayar untuk konfirmasi Admin SOB 7', canvas.width / 2, 914);

  return canvas;
}

export function buildQrisDownloadFilename(input: {
  bookingCode?: string;
  amount: number;
}): string {
  const safeCode = input.bookingCode
    ? input.bookingCode.replace(/[^a-zA-Z0-9_-]/g, '')
    : 'booking';
  return `qris-sob7-${safeCode}-${Math.round(input.amount)}.png`;
}

/**
 * Mengunduh gambar PNG QRIS dengan nominal otomatis.
 */
export async function downloadQrisPng(input: DownloadableQrisInput): Promise<string> {
  const filename = buildQrisDownloadFilename(input);
  const payload = buildDynamicQrisPayload(input.amount, input.staticPayload);

  let dataUrl: string;
  try {
    const posterCanvas = await renderQrisPosterCanvas(input);
    dataUrl = posterCanvas.toDataURL('image/png');
  } catch {
    dataUrl = await generateQrisDataUrl(payload, 512);
  }

  const anchor = document.createElement('a');
  anchor.href = dataUrl;
  anchor.download = filename;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  return filename;
}
