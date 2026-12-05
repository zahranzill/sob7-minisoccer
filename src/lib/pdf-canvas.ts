// Utilitas pembentuk dokumen PDF A4 Landscape murni tanpa ketergantungan eksternal (1 pt = 1/72 inci)

export const PAGE_W = 842;
export const PAGE_H = 595;
export const MARGIN_X = 36;
export const MARGIN_TOP = 32;
export const MARGIN_BOTTOM = 40;
export const CONTENT_W = PAGE_W - MARGIN_X * 2; // 770 pt
export const MAX_TOP_Y = PAGE_H - MARGIN_BOTTOM;

export type PdfFontAlias = 'F1' | 'F2' | 'F3';

export interface TableColumn {
  label: string;
  width: number;
  align?: 'left' | 'right';
}

export interface KpiCardSpec {
  title: string;
  value: string;
  detail: string;
  accent: string;
}

export function toPdfSafeText(input: string | number | null | undefined): string {
  if (input === null || input === undefined) return '';
  return String(input)
    .replace(/[\u00A0\u202F]/g, ' ')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u00B7\u2022]/g, '|')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2265/g, '>=')
    .replace(/\u2264/g, '<=')
    .replace(/[^\x20-\xFF]/g, '');
}

export function escapePdfLiteral(text: string): string {
  return toPdfSafeText(text).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

export function estimateTextWidth(text: string, fontSize: number, font: PdfFontAlias): number {
  const safe = toPdfSafeText(text);
  const factor = font === 'F2' ? 0.56 : font === 'F3' ? 0.6 : 0.52;
  let width = 0;
  for (let i = 0; i < safe.length; i += 1) {
    const ch = safe[i]!;
    if ('ilI.,:;!| '.includes(ch)) {
      width += fontSize * 0.28;
    } else if ('mwMW@'.includes(ch)) {
      width += fontSize * 0.78;
    } else {
      width += fontSize * factor;
    }
  }
  return width;
}

export function fitTextToWidth(
  text: string,
  maxWidth: number,
  fontSize: number,
  font: PdfFontAlias,
): string {
  const safe = toPdfSafeText(text);
  if (estimateTextWidth(safe, fontSize, font) <= maxWidth) {
    return safe;
  }
  let trimmed = safe;
  while (trimmed.length > 2 && estimateTextWidth(`${trimmed}...`, fontSize, font) > maxWidth) {
    trimmed = trimmed.slice(0, -1);
  }
  return trimmed.length > 0 ? `${trimmed}...` : '';
}

export function fmtRgb(hex: string): string {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return `${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)}`;
}

export class PdfDocCanvas {
  private pages: string[][] = [[]];
  private cursorY = MARGIN_TOP;
  private readonly periodLabel: string;
  private readonly roleTitle: string;

  constructor(periodLabel: string, roleTitle: string) {
    this.periodLabel = periodLabel;
    this.roleTitle = roleTitle;
  }

  get y(): number {
    return this.cursorY;
  }

  set y(val: number) {
    this.cursorY = val;
  }

  private get currentOps(): string[] {
    return this.pages[this.pages.length - 1]!;
  }

  private toPdfY(topY: number): number {
    return PAGE_H - topY;
  }

  newPage(): void {
    this.pages.push([]);
    this.cursorY = MARGIN_TOP;
    this.drawRect(MARGIN_X, this.cursorY, CONTENT_W, 24, '#0a1d56');
    this.drawText(
      `SOB.7 MINI SOCCER | ${this.roleTitle} | Periode ${this.periodLabel} (Lanjutan)`,
      MARGIN_X + 10,
      this.cursorY + 16,
      9,
      'F2',
      '#ffffff',
    );
    this.cursorY += 34;
  }

  ensureSpace(neededHeight: number, onNewPage?: () => void): void {
    if (this.cursorY + neededHeight > MAX_TOP_Y) {
      this.newPage();
      onNewPage?.();
    }
  }

  drawRect(
    x: number,
    topY: number,
    w: number,
    h: number,
    fillHex?: string,
    strokeHex?: string,
    lineWidth = 0.75,
  ): void {
    const pdfBottom = this.toPdfY(topY + h);
    const ops: string[] = ['q'];
    if (fillHex) ops.push(`${fmtRgb(fillHex)} rg`);
    if (strokeHex) ops.push(`${lineWidth} w ${fmtRgb(strokeHex)} RG`);
    ops.push(`${x.toFixed(2)} ${pdfBottom.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re`);
    if (fillHex && strokeHex) ops.push('B');
    else if (fillHex) ops.push('f');
    else if (strokeHex) ops.push('S');
    ops.push('Q');
    this.currentOps.push(ops.join('\n'));
  }

  drawLine(
    x1: number,
    topY1: number,
    x2: number,
    topY2: number,
    strokeHex = '#cbd5e1',
    lineWidth = 0.75,
  ): void {
    const y1 = this.toPdfY(topY1);
    const y2 = this.toPdfY(topY2);
    this.currentOps.push(
      `q ${lineWidth} w ${fmtRgb(strokeHex)} RG ${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S Q`,
    );
  }

  drawText(
    text: string,
    x: number,
    baselineTopY: number,
    fontSize: number,
    font: PdfFontAlias = 'F1',
    colorHex = '#0f172a',
    align: 'left' | 'right' = 'left',
  ): void {
    const safe = toPdfSafeText(text);
    const drawX = align === 'right' ? x - estimateTextWidth(safe, fontSize, font) : x;
    const py = this.toPdfY(baselineTopY);
    this.currentOps.push(
      `q BT /${font} ${fontSize} Tf ${fmtRgb(colorHex)} rg 1 0 0 1 ${drawX.toFixed(2)} ${py.toFixed(2)} Tm (${escapePdfLiteral(safe)}) Tj ET Q`,
    );
  }

  drawSectionTitle(title: string, subtitle?: string): void {
    this.ensureSpace(64);
    this.drawRect(MARGIN_X, this.cursorY, 4, 14, '#1d4ed8');
    this.drawText(title, MARGIN_X + 10, this.cursorY + 11, 11.5, 'F2', '#0f172a');
    if (subtitle) {
      this.drawText(subtitle, PAGE_W - MARGIN_X, this.cursorY + 11, 8.5, 'F1', '#64748b', 'right');
    }
    this.cursorY += 20;
  }

  buildPageStreams(footerLeft: string): string[] {
    const totalPages = this.pages.length;
    return this.pages.map((ops, index) => {
      const footerY = PAGE_H - 22;
      const pageOps = [...ops];
      const lineY = PAGE_H - (footerY - 12);
      pageOps.push(
        `q 0.5 w ${fmtRgb('#cbd5e1')} RG ${MARGIN_X} ${lineY.toFixed(2)} m ${(PAGE_W - MARGIN_X).toFixed(2)} ${lineY.toFixed(2)} l S Q`,
      );
      const py = PAGE_H - footerY;
      pageOps.push(
        `q BT /F1 8 Tf ${fmtRgb('#64748b')} rg 1 0 0 1 ${MARGIN_X} ${py.toFixed(2)} Tm (${escapePdfLiteral(footerLeft)}) Tj ET Q`,
      );
      const pageLabel = `Halaman ${index + 1} dari ${totalPages}`;
      const rightX = PAGE_W - MARGIN_X - estimateTextWidth(pageLabel, 8, 'F2');
      pageOps.push(
        `q BT /F2 8 Tf ${fmtRgb('#334155')} rg 1 0 0 1 ${rightX.toFixed(2)} ${py.toFixed(2)} Tm (${escapePdfLiteral(pageLabel)}) Tj ET Q`,
      );
      return pageOps.join('\n');
    });
  }
}

export function drawHeaderBanner(
  doc: PdfDocCanvas,
  params: {
    eyebrow?: string;
    title: string;
    subtitle: string;
    badgeText?: string | null;
    badgeColor?: string;
    accentColor?: string;
  },
): void {
  doc.drawRect(MARGIN_X, doc.y, CONTENT_W, 68, '#061233');
  doc.drawRect(MARGIN_X, doc.y + 64, CONTENT_W, 4, params.accentColor ?? '#1d4ed8');
  doc.drawText(
    params.eyebrow ?? 'SOB.7 MINI SOCCER - DOKUMEN RESMI',
    MARGIN_X + 16,
    doc.y + 20,
    9,
    'F2',
    '#7dd3fc',
  );
  doc.drawText(params.title, MARGIN_X + 16, doc.y + 40, 16, 'F2', '#ffffff');
  doc.drawText(
    fitTextToWidth(params.subtitle, CONTENT_W - 32, 8.5, 'F1'),
    MARGIN_X + 16,
    doc.y + 56,
    8.5,
    'F1',
    '#dbeafe',
  );
  if (params.badgeText) {
    const badgeW = estimateTextWidth(params.badgeText, 8.5, 'F2') + 16;
    doc.drawRect(
      PAGE_W - MARGIN_X - badgeW - 14,
      doc.y + 18,
      badgeW,
      18,
      params.badgeColor ?? '#1d4ed8',
    );
    doc.drawText(
      params.badgeText,
      PAGE_W - MARGIN_X - badgeW - 6,
      doc.y + 30,
      8.5,
      'F2',
      '#ffffff',
    );
  }
  doc.y += 82;
}

export function drawKpiCardsRow(doc: PdfDocCanvas, cards: KpiCardSpec[]): void {
  if (cards.length === 0) return;
  const kpiGap = 10;
  const kpiW = (CONTENT_W - kpiGap * (cards.length - 1)) / cards.length;
  const kpiH = 58;
  doc.ensureSpace(kpiH + 14);
  cards.forEach((card, idx) => {
    const cx = MARGIN_X + idx * (kpiW + kpiGap);
    doc.drawRect(cx, doc.y, kpiW, kpiH, '#ffffff', '#cbd5e1', 0.75);
    doc.drawRect(cx, doc.y, kpiW, 3.5, card.accent);
    doc.drawText(card.title, cx + 10, doc.y + 17, 7.5, 'F2', '#64748b');
    doc.drawText(
      fitTextToWidth(card.value, kpiW - 20, 13.5, 'F2'),
      cx + 10,
      doc.y + 36,
      13.5,
      'F2',
      '#0f172a',
    );
    doc.drawText(
      fitTextToWidth(card.detail, kpiW - 20, 7.5, 'F1'),
      cx + 10,
      doc.y + 50,
      7.5,
      'F1',
      '#475569',
    );
  });
  doc.y += kpiH + 14;
}

export function drawTableHeader(doc: PdfDocCanvas, cols: TableColumn[]): void {
  const rowH = 22;
  doc.drawRect(MARGIN_X, doc.y, CONTENT_W, rowH, '#0f172a');
  let colX = MARGIN_X;
  for (const col of cols) {
    const textX = col.align === 'right' ? colX + col.width - 6 : colX + 6;
    doc.drawText(
      fitTextToWidth(col.label, col.width - 12, 8.5, 'F2'),
      textX,
      doc.y + 14.5,
      8.5,
      'F2',
      '#ffffff',
      col.align ?? 'left',
    );
    colX += col.width;
  }
  doc.y += rowH;
}

export function drawTableRow(
  doc: PdfDocCanvas,
  cols: TableColumn[],
  values: string[],
  rowIndex: number,
  options?: { isTotalRow?: boolean; colFonts?: PdfFontAlias[]; colColors?: string[] },
): void {
  const rowH = 19;
  doc.ensureSpace(rowH, () => drawTableHeader(doc, cols));

  const bgHex = options?.isTotalRow ? '#eff6ff' : rowIndex % 2 === 1 ? '#f8fafc' : '#ffffff';
  doc.drawRect(MARGIN_X, doc.y, CONTENT_W, rowH, bgHex, '#e2e8f0', 0.5);

  let colX = MARGIN_X;
  cols.forEach((col, i) => {
    const font: PdfFontAlias = options?.colFonts?.[i] ?? (options?.isTotalRow ? 'F2' : 'F1');
    const color = options?.colColors?.[i] ?? (options?.isTotalRow ? '#0f172a' : '#1e293b');
    const fontSize = options?.isTotalRow ? 8.5 : 8;
    const textX = col.align === 'right' ? colX + col.width - 6 : colX + 6;
    const clipped = fitTextToWidth(values[i] ?? '-', col.width - 12, fontSize, font);
    doc.drawText(clipped, textX, doc.y + 13, fontSize, font, color, col.align ?? 'left');
    colX += col.width;
  });

  doc.y += rowH;
}

export function serializePdfFromStreams(pageStreams: string[]): Buffer {
  const totalPages = pageStreams.length;
  const pageObjIds: number[] = [];
  for (let i = 0; i < totalPages; i += 1) {
    pageObjIds.push(6 + i * 2);
  }

  const objects: Array<{ id: number; body: string }> = [
    { id: 1, body: '<< /Type /Catalog /Pages 2 0 R >>' },
    {
      id: 2,
      body: `<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${totalPages} >>`,
    },
    {
      id: 3,
      body: '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    },
    {
      id: 4,
      body: '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
    },
    {
      id: 5,
      body: '<< /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold /Encoding /WinAnsiEncoding >>',
    },
  ];

  pageStreams.forEach((streamText, i) => {
    const pageId = 6 + i * 2;
    const contentId = pageId + 1;
    const streamLen = Buffer.byteLength(streamText, 'latin1');

    objects.push({
      id: pageId,
      body:
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] ` +
        `/Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> ` +
        `/Contents ${contentId} 0 R >>`,
    });
    objects.push({
      id: contentId,
      body: `<< /Length ${streamLen} >>\nstream\n${streamText}\nendstream`,
    });
  });

  const parts: Buffer[] = [Buffer.from('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n', 'latin1')];
  let byteOffset = parts[0]!.length;
  const offsets: number[] = [0];

  for (const obj of objects) {
    offsets[obj.id] = byteOffset;
    const chunk = Buffer.from(`${obj.id} 0 obj\n${obj.body}\nendobj\n`, 'latin1');
    parts.push(chunk);
    byteOffset += chunk.length;
  }

  const xrefOffset = byteOffset;
  const maxObjId = objects.length;
  const xrefLines: string[] = [`xref\n0 ${maxObjId + 1}\n0000000000 65535 f \n`];
  for (let id = 1; id <= maxObjId; id += 1) {
    xrefLines.push(`${String(offsets[id] ?? 0).padStart(10, '0')} 00000 n \n`);
  }

  const trailer =
    `trailer\n<< /Size ${maxObjId + 1} /Root 1 0 R >>\n` + `startxref\n${xrefOffset}\n%%EOF\n`;

  parts.push(Buffer.from(xrefLines.join('') + trailer, 'latin1'));
  return Buffer.concat(parts);
}
