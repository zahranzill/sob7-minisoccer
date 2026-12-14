import { formatIdr, formatJakartaDateTime, formatJakartaSchedule } from '@/lib/format';
import { getBookingStatusMeta } from '@/lib/labels';
import {
  CONTENT_W,
  MARGIN_X,
  PdfDocCanvas,
  drawHeaderBanner,
  drawKpiCardsRow,
  drawTableHeader,
  drawTableRow,
  fitTextToWidth,
  serializePdfFromStreams,
  type KpiCardSpec,
  type TableColumn,
} from '@/lib/pdf-canvas';
import {
  REFEREE_FEE_PER_HOUR,
  computeRefereeFee,
  type FieldAndRefereeOverview,
  type MaintenanceStatusLevel,
} from './operations-service';

function formatHoursLabel(hours: number): string {
  const clean = Math.round(hours * 100) / 100;
  return `${clean} jam`;
}

function getMaintenancePdfTheme(status: MaintenanceStatusLevel) {
  if (status === 'OVERDUE') {
    return {
      accent: '#e11d48',
      barColor: '#e11d48',
      alertBg: '#fff1f2',
      alertBorder: '#fda4af',
      alertText: '#881337',
      badgeColor: '#be123c',
    };
  }
  if (status === 'DUE_SOON') {
    return {
      accent: '#d97706',
      barColor: '#f59e0b',
      alertBg: '#fffbeb',
      alertBorder: '#fcd34d',
      alertText: '#78350f',
      badgeColor: '#b45309',
    };
  }
  return {
    accent: '#059669',
    barColor: '#2563eb',
    alertBg: '#eff6ff',
    alertBorder: '#bfdbfe',
    alertText: '#1e3a8a',
    badgeColor: '#047857',
  };
}

/**
 * Menghasilkan file PDF (.pdf) A4 Landscape untuk laporan pemakaian lapangan harian,
 * status siklus pemeliharaan berkala (75-100 jam), dan riwayat pemeliharaan.
 */
export function buildFieldMaintenancePdf(
  overview: FieldAndRefereeOverview,
  options?: {
    exportedByRole?: 'admin' | 'owner';
    now?: Date;
  },
): Buffer {
  const isOwner = options?.exportedByRole === 'owner';
  const roleLabel = isOwner ? 'Pemilik (Owner)' : 'Admin / Kasir';
  const printedAt = formatJakartaDateTime((options?.now ?? new Date()).toISOString());
  const periodLabel = `${overview.fromDate} s.d. ${overview.toDate}`;
  const docTitle = 'LAPORAN PEMAKAIAN & PEMELIHARAAN LAPANGAN';

  const doc = new PdfDocCanvas(periodLabel, docTitle);
  const { fieldMaintenance, dailyUsage } = overview;
  const theme = getMaintenancePdfTheme(fieldMaintenance.status);

  drawHeaderBanner(doc, {
    eyebrow: 'SOB.7 MINI SOCCER - OPERASIONAL & PERAWATAN LAPANGAN',
    title: docTitle,
    subtitle: `Periode Harian: ${periodLabel}  |  Peran: ${roleLabel}  |  Dicetak: ${printedAt}`,
    badgeText: fieldMaintenance.statusLabel,
    badgeColor: theme.badgeColor,
    accentColor: isOwner ? '#b45309' : '#1d4ed8',
  });

  // Bagian 1: Ringkasan Siklus Pemeliharaan
  doc.drawSectionTitle(
    'Ringkasan Status Pemakaian & Siklus Pemeliharaan (75-100 Jam)',
    fieldMaintenance.lastMaintenance
      ? `Terakhir: ${formatJakartaDateTime(fieldMaintenance.lastMaintenance.performedAt)}`
      : 'Belum pernah dicatat maintenance',
  );

  const kpiCards: KpiCardSpec[] = [
    {
      title: 'PEMAKAIAN SIKLUS SAAT INI',
      value: `${fieldMaintenance.cycleHours} / ${fieldMaintenance.maxThresholdHours} Jam`,
      detail: `${fieldMaintenance.cycleMatchCount} pertandingan | Target perawatan ${fieldMaintenance.minThresholdHours}-${fieldMaintenance.maxThresholdHours} jam`,
      accent: theme.accent,
    },
    {
      title: 'STATUS AMBANG BATAS',
      value:
        fieldMaintenance.status === 'OVERDUE'
          ? 'Wajib Maintenance'
          : fieldMaintenance.status === 'DUE_SOON'
            ? 'Jadwalkan Maintenance'
            : `Sisa ${fieldMaintenance.remainingToMinHours} Jam`,
      detail: fieldMaintenance.mustMaintenance
        ? 'Melewati batas maksimal 100 jam pemakaian'
        : fieldMaintenance.needsMaintenance
          ? `Memasuki batas minimal 75 jam (sisa ${fieldMaintenance.remainingToMaxHours} jam ke 100 jam)`
          : 'Lapangan dalam kondisi aman di bawah 75 jam',
      accent: '#0284c7',
    },
    {
      title: 'PEMAKAIAN HARI INI',
      value: formatHoursLabel(fieldMaintenance.todayUsedHours),
      detail: `Terjadwal: ${formatHoursLabel(fieldMaintenance.todayScheduledHours)} | Total: ${formatHoursLabel(fieldMaintenance.todayTotalBookedHours)}`,
      accent: '#2563eb',
    },
    {
      title: 'AKUMULASI PEMAKAIAN',
      value: `${fieldMaintenance.monthUsedHours} Jam Bulan Ini`,
      detail: `Total sejak awal: ${fieldMaintenance.totalLifetimeUsedHours} jam | ${fieldMaintenance.logs.length}x maintenance`,
      accent: '#475569',
    },
  ];
  drawKpiCardsRow(doc, kpiCards);

  // Kotak Progres Bar Indikator 75 - 100 Jam
  const gaugeH = 62;
  doc.ensureSpace(gaugeH + 14);
  doc.drawRect(MARGIN_X, doc.y, CONTENT_W, gaugeH, theme.alertBg, theme.alertBorder, 0.75);
  doc.drawText(
    `Indikator Siklus Pemeliharaan: ${fieldMaintenance.cycleHours} jam dari batas maksimal 100 jam (${fieldMaintenance.progressToMaxPercent}%)`,
    MARGIN_X + 12,
    doc.y + 16,
    8.5,
    'F2',
    theme.alertText,
  );
  const barX = MARGIN_X + 12;
  const barY = doc.y + 23;
  const barW = CONTENT_W - 24;
  const barH = 10;
  doc.drawRect(barX, barY, barW, barH, '#ffffff', '#cbd5e1', 0.5);
  const fillW = Math.max(0, Math.min(barW, (barW * fieldMaintenance.progressToMaxPercent) / 100));
  if (fillW > 0) {
    doc.drawRect(barX, barY, fillW, barH, theme.barColor);
  }
  const threshold75X = barX + barW * 0.75;
  doc.drawLine(threshold75X, barY - 2, threshold75X, barY + barH + 2, '#0f172a', 1);
  doc.drawText('0 jam', barX, barY + 20, 7, 'F1', '#64748b');
  doc.drawText(
    '75 jam (Batas Minimal Maintenance)',
    threshold75X - 45,
    barY + 20,
    7,
    'F2',
    '#334155',
  );
  doc.drawText('100 jam (Maksimal)', barX + barW, barY + 20, 7, 'F2', '#334155', 'right');
  doc.drawText(
    fitTextToWidth(fieldMaintenance.statusDescription, CONTENT_W - 24, 7.5, 'F1'),
    MARGIN_X + 12,
    doc.y + 54,
    7.5,
    'F1',
    theme.alertText,
  );
  doc.y += gaugeH + 14;

  // Bagian 2: Tabel Pemakaian Lapangan Per Hari
  doc.drawSectionTitle('Pemakaian Lapangan Per Hari', `${dailyUsage.length} Hari (${periodLabel})`);
  const dailyCols: TableColumn[] = [
    { label: 'No.', width: 42 },
    { label: 'Tanggal', width: 118 },
    { label: 'Hari', width: 140 },
    { label: 'Pertandingan', width: 110, align: 'right' },
    { label: 'Jam Terpakai', width: 120, align: 'right' },
    { label: 'Jam Terjadwal', width: 120, align: 'right' },
    { label: 'Total Jam Booking', width: 120, align: 'right' },
  ];
  drawTableHeader(doc, dailyCols);

  if (dailyUsage.length === 0) {
    drawTableRow(
      doc,
      [{ label: 'Keterangan', width: CONTENT_W }],
      [`Belum ada data pemakaian lapangan pada periode ${periodLabel}.`],
      0,
    );
  } else {
    dailyUsage.forEach((row, idx) => {
      drawTableRow(
        doc,
        dailyCols,
        [
          String(idx + 1),
          row.date,
          row.dayLabel,
          `${row.matchCount} laga`,
          formatHoursLabel(row.playedHours),
          formatHoursLabel(row.scheduledHours),
          formatHoursLabel(row.totalBookedHours),
        ],
        idx,
        { colFonts: ['F1', 'F3', 'F1', 'F1', 'F2', 'F1', 'F2'] },
      );
    });

    const sumMatches = dailyUsage.reduce((s, r) => s + r.matchCount, 0);
    const sumPlayed = Math.round(dailyUsage.reduce((s, r) => s + r.playedHours, 0) * 100) / 100;
    const sumScheduled =
      Math.round(dailyUsage.reduce((s, r) => s + r.scheduledHours, 0) * 100) / 100;
    const sumTotal = Math.round(dailyUsage.reduce((s, r) => s + r.totalBookedHours, 0) * 100) / 100;

    drawTableRow(
      doc,
      dailyCols,
      [
        'TOTAL',
        `${dailyUsage.length} hari`,
        '',
        `${sumMatches} laga`,
        formatHoursLabel(sumPlayed),
        formatHoursLabel(sumScheduled),
        formatHoursLabel(sumTotal),
      ],
      0,
      { isTotalRow: true },
    );
  }
  doc.y += 14;

  // Bagian 3: Tabel Riwayat Pemeliharaan Lapangan
  const logs = fieldMaintenance.logs;
  doc.drawSectionTitle('Riwayat Pemeliharaan Lapangan', `${logs.length} Catatan`);
  const logCols: TableColumn[] = [
    { label: 'No.', width: 42 },
    { label: 'Waktu Pemeliharaan (WIB)', width: 170 },
    { label: 'Jam Saat Maintenance', width: 130, align: 'right' },
    { label: 'Petugas Pencatat', width: 150 },
    { label: 'Catatan Pemeliharaan', width: 278 },
  ];
  drawTableHeader(doc, logCols);

  if (logs.length === 0) {
    drawTableRow(
      doc,
      [{ label: 'Keterangan', width: CONTENT_W }],
      ['Belum ada riwayat pemeliharaan lapangan yang dicatat.'],
      0,
    );
  } else {
    logs.forEach((log, idx) => {
      drawTableRow(
        doc,
        logCols,
        [
          String(idx + 1),
          formatJakartaDateTime(log.performedAt),
          formatHoursLabel(log.hoursAtMaintenance),
          log.performedByName ?? '-',
          log.notes ?? '-',
        ],
        idx,
        { colFonts: ['F1', 'F1', 'F2', 'F1', 'F1'] },
      );
    });
  }

  const pageStreams = doc.buildPageStreams(
    `SOB.7 Mini Soccer | Pemeliharaan Lapangan (${periodLabel}) | Dicetak: ${printedAt}`,
  );
  return serializePdfFromStreams(pageStreams);
}

/**
 * Menghasilkan file PDF (.pdf) A4 Landscape untuk laporan rekapitulasi jam kerja wasit,
 * daftar pertandingan yang dipimpin setiap wasit, dan daftar laga yang belum memiliki wasit.
 */
export function buildRefereeWorkloadPdf(
  overview: FieldAndRefereeOverview,
  options?: {
    exportedByRole?: 'admin' | 'owner';
    q?: string;
    now?: Date;
  },
): Buffer {
  const isOwner = options?.exportedByRole === 'owner';
  const roleLabel = isOwner ? 'Pemilik (Owner)' : 'Admin / Kasir';
  const printedAt = formatJakartaDateTime((options?.now ?? new Date()).toISOString());
  const periodLabel = `${overview.fromDate} s.d. ${overview.toDate}`;
  const docTitle = 'LAPORAN REKAP JAM KERJA WASIT';
  const searchQuery = (options?.q ?? '').trim();

  const doc = new PdfDocCanvas(periodLabel, docTitle);
  const { refereeSummary, unassignedBookings } = overview;

  const filteredReferees = searchQuery
    ? overview.referees.filter((r) =>
        r.refereeName.toLowerCase().includes(searchQuery.toLowerCase()),
      )
    : overview.referees;

  drawHeaderBanner(doc, {
    eyebrow: 'SOB.7 MINI SOCCER - REKAPITULASI TUGAS, JAM KERJA & UPAH WASIT',
    title: docTitle,
    subtitle: `Periode: ${periodLabel}  |  Tarif: ${formatIdr(REFEREE_FEE_PER_HOUR)}/jam  |  Peran: ${roleLabel}  |  Dicetak: ${printedAt}`,
    badgeText: searchQuery ? `Filter: ${searchQuery}` : `${filteredReferees.length} Wasit`,
    badgeColor: isOwner ? '#b45309' : '#1d4ed8',
    accentColor: isOwner ? '#b45309' : '#1d4ed8',
  });

  const todayFeeTotal = refereeSummary.todayFee ?? computeRefereeFee(refereeSummary.todayHours);
  const monthFeeTotal = refereeSummary.monthFee ?? computeRefereeFee(refereeSummary.monthHours);
  const allTimeFeeTotal =
    refereeSummary.totalFeeAllTime ?? computeRefereeFee(refereeSummary.totalHoursAllTime);

  // Bagian 1: Ringkasan Indikator Wasit
  doc.drawSectionTitle('Ringkasan Jam Kerja & Upah Wasit', `Periode ${periodLabel} (${formatIdr(REFEREE_FEE_PER_HOUR)}/jam)`);
  const kpiCards: KpiCardSpec[] = [
    {
      title: 'JUMLAH WASIT TERCATAT',
      value: `${filteredReferees.length} Wasit`,
      detail: searchQuery
        ? `Disaring dari total ${refereeSummary.totalReferees} wasit aktif`
        : `Tarif upah wasit: ${formatIdr(REFEREE_FEE_PER_HOUR)} per jam`,
      accent: '#2563eb',
    },
    {
      title: 'HARI INI (JAM & UPAH)',
      value: formatHoursLabel(refereeSummary.todayHours),
      detail: `${refereeSummary.todayMatches} laga | Upah: ${formatIdr(todayFeeTotal)}`,
      accent: '#0284c7',
    },
    {
      title: 'BULAN INI (JAM & UPAH)',
      value: formatHoursLabel(refereeSummary.monthHours),
      detail: `${refereeSummary.monthMatches} laga | Upah: ${formatIdr(monthFeeTotal)}`,
      accent: '#059669',
    },
    {
      title: 'TOTAL UPAH KESELURUHAN',
      value: formatIdr(allTimeFeeTotal),
      detail: `${formatHoursLabel(refereeSummary.totalHoursAllTime)} (${refereeSummary.totalMatchesAllTime} laga) | Kosong: ${refereeSummary.unassignedCount}`,
      accent: '#d97706',
    },
  ];
  drawKpiCardsRow(doc, kpiCards);

  // Bagian 2: Rekap Jam Kerja per Wasit
  doc.drawSectionTitle('Rekapitulasi Jam Kerja & Upah per Wasit', `${filteredReferees.length} Wasit`);
  const refCols: TableColumn[] = [
    { label: 'No.', width: 32 },
    { label: 'Nama Wasit', width: 138 },
    { label: 'Hari Ini', width: 92, align: 'right' },
    { label: 'Bulan Ini', width: 95, align: 'right' },
    { label: 'Periode Dipilih', width: 105, align: 'right' },
    { label: 'Total Jam', width: 98, align: 'right' },
    { label: 'Total Upah', width: 105, align: 'right' },
    { label: 'Terakhir Bertugas', width: 105 },
  ];
  drawTableHeader(doc, refCols);

  if (filteredReferees.length === 0) {
    drawTableRow(
      doc,
      [{ label: 'Keterangan', width: CONTENT_W }],
      [
        searchQuery
          ? `Tidak ditemukan data wasit yang cocok dengan filter "${searchQuery}".`
          : 'Belum ada data jam kerja wasit tercatat pada sistem.',
      ],
      0,
    );
  } else {
    filteredReferees.forEach((ref, idx) => {
      const refTotalFee = ref.totalFee ?? computeRefereeFee(ref.totalHours);
      drawTableRow(
        doc,
        refCols,
        [
          String(idx + 1),
          ref.refereeName,
          `${ref.todayHours} jam (${ref.todayMatches} laga)`,
          `${ref.monthHours} jam (${ref.monthMatches} laga)`,
          `${ref.periodHours} jam (${ref.periodMatches} laga)`,
          `${ref.totalHours} jam (${ref.totalMatches} laga)`,
          formatIdr(refTotalFee),
          ref.lastMatchAt ? formatJakartaDateTime(ref.lastMatchAt) : '-',
        ],
        idx,
        { colFonts: ['F1', 'F2', 'F1', 'F1', 'F1', 'F2', 'F2', 'F1'] },
      );
    });

    const sumTodayH =
      Math.round(filteredReferees.reduce((s, r) => s + r.todayHours, 0) * 100) / 100;
    const sumTodayM = filteredReferees.reduce((s, r) => s + r.todayMatches, 0);
    const sumMonthH =
      Math.round(filteredReferees.reduce((s, r) => s + r.monthHours, 0) * 100) / 100;
    const sumMonthM = filteredReferees.reduce((s, r) => s + r.monthMatches, 0);
    const sumPeriodH =
      Math.round(filteredReferees.reduce((s, r) => s + r.periodHours, 0) * 100) / 100;
    const sumPeriodM = filteredReferees.reduce((s, r) => s + r.periodMatches, 0);
    const sumTotalH =
      Math.round(filteredReferees.reduce((s, r) => s + r.totalHours, 0) * 100) / 100;
    const sumTotalM = filteredReferees.reduce((s, r) => s + r.totalMatches, 0);
    const sumTotalFee = filteredReferees.reduce(
      (s, r) => s + (r.totalFee ?? computeRefereeFee(r.totalHours)),
      0,
    );

    drawTableRow(
      doc,
      refCols,
      [
        'TOTAL',
        `${filteredReferees.length} wasit`,
        `${sumTodayH} jam (${sumTodayM})`,
        `${sumMonthH} jam (${sumMonthM})`,
        `${sumPeriodH} jam (${sumPeriodM})`,
        `${sumTotalH} jam (${sumTotalM})`,
        formatIdr(sumTotalFee),
        '',
      ],
      0,
      { isTotalRow: true },
    );
  }
  doc.y += 14;

  // Bagian 3: Riwayat Pertandingan yang Dipimpin Wasit
  const matchRows = filteredReferees.flatMap((ref) =>
    ref.matches.map((m) => ({
      refereeName: ref.refereeName,
      bookingCode: m.bookingCode,
      schedule: formatJakartaSchedule(m.startAt, m.endAt),
      customerName: m.customerName,
      statusLabel: getBookingStatusMeta(m.status).label,
      hours: m.hours,
      fee: m.fee ?? computeRefereeFee(m.hours),
    })),
  );

  doc.drawSectionTitle(
    'Rincian Pertandingan Terbaru per Wasit',
    `${matchRows.length} Pertandingan`,
  );
  const matchCols: TableColumn[] = [
    { label: 'Nama Wasit', width: 125 },
    { label: 'Kode', width: 65 },
    { label: 'Jadwal Main (WIB)', width: 175 },
    { label: 'Pelanggan / Tim', width: 160 },
    { label: 'Status', width: 90 },
    { label: 'Durasi', width: 65, align: 'right' },
    { label: 'Upah Wasit', width: 90, align: 'right' },
  ];
  drawTableHeader(doc, matchCols);

  if (matchRows.length === 0) {
    drawTableRow(
      doc,
      [{ label: 'Keterangan', width: CONTENT_W }],
      ['Belum ada riwayat pertandingan yang memiliki catatan wasit.'],
      0,
    );
  } else {
    matchRows.forEach((row, idx) => {
      drawTableRow(
        doc,
        matchCols,
        [
          row.refereeName,
          row.bookingCode,
          row.schedule,
          row.customerName,
          row.statusLabel,
          formatHoursLabel(row.hours),
          formatIdr(row.fee),
        ],
        idx,
        { colFonts: ['F2', 'F3', 'F1', 'F1', 'F1', 'F2', 'F2'] },
      );
    });
  }

  // Bagian 4: Laga yang Belum Diisi Wasit (jika ada)
  if (!searchQuery && unassignedBookings.length > 0) {
    doc.y += 14;
    doc.drawSectionTitle(
      'Pertandingan Check-in / Selesai Belum Diisi Wasit',
      `${unassignedBookings.length} Pertandingan`,
    );
    const missingCols: TableColumn[] = [
      { label: 'No.', width: 42 },
      { label: 'Kode', width: 80 },
      { label: 'Jadwal Main (WIB)', width: 228 },
      { label: 'Pelanggan / Tim', width: 215 },
      { label: 'Status', width: 120 },
      { label: 'Durasi', width: 85, align: 'right' },
    ];
    drawTableHeader(doc, missingCols);
    unassignedBookings.forEach((item, idx) => {
      drawTableRow(
        doc,
        missingCols,
        [
          String(idx + 1),
          item.bookingCode,
          formatJakartaSchedule(item.startAt, item.endAt),
          item.customerName,
          getBookingStatusMeta(item.status).label,
          formatHoursLabel(item.hours),
        ],
        idx,
        { colFonts: ['F1', 'F3', 'F1', 'F1', 'F1', 'F2'] },
      );
    });
  }

  const pageStreams = doc.buildPageStreams(
    `SOB.7 Mini Soccer | Rekap Jam Kerja Wasit (${periodLabel}) | Dicetak: ${printedAt}`,
  );
  return serializePdfFromStreams(pageStreams);
}
