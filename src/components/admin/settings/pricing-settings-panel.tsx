'use client';

import { useActionState, useState } from 'react';
import type { DayType } from '@/db/types';
import {
  deleteHolidayAction,
  publishPricingScheduleAction,
  updateOperatingHoursAction,
  upsertHolidayAction,
} from '@/modules/venue/actions';
import type { ActionState } from '@/modules/auth/actions';
import type { HolidayRecord, OperatingHourRecord, PricingRuleRecord } from '@/modules/venue/types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Field, FieldLabel } from '@/components/ui/field';

const DAY_NAMES = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

function getDayTypeLabel(dayType: DayType): string {
  switch (dayType) {
    case 'WEEKDAY':
      return 'Senin–Jumat';
    case 'WEEKEND':
      return 'Sabtu–Minggu';
    case 'HOLIDAY':
      return 'Hari Libur';
    default:
      return dayType;
  }
}

interface DraftRuleRow {
  label: string;
  isPeak: boolean;
  startTime: string;
  endTime: string;
  pricePerHour: number;
}

function StatusBanner({ state }: { state?: ActionState }) {
  if (!state) return null;
  if (state.error) {
    return (
      <div
        role="alert"
        className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
      >
        {state.error}
      </div>
    );
  }
  if (state.ok && state.message) {
    return (
      <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
        {state.message}
      </div>
    );
  }
  return null;
}

export function PricingSettingsPanel({
  pricingRules,
  operatingHours,
  holidays,
}: {
  pricingRules: PricingRuleRecord[];
  operatingHours: OperatingHourRecord[];
  holidays: HolidayRecord[];
}) {
  const [dayType, setDayType] = useState<'ALL' | DayType>('WEEKDAY');
  const [effectiveFrom, setEffectiveFrom] = useState('2026-12-01');
  const [draftRules, setDraftRules] = useState<DraftRuleRow[]>([
    {
      label: 'Pagi',
      isPeak: false,
      startTime: '07:00',
      endTime: '14:00',
      pricePerHour: 325000,
    },
    {
      label: 'Sore',
      isPeak: false,
      startTime: '14:00',
      endTime: '17:00',
      pricePerHour: 425000,
    },
    {
      label: 'Malam',
      isPeak: true,
      startTime: '17:00',
      endTime: '24:00',
      pricePerHour: 525000,
    },
  ]);

  const [pricingState, pricingAction, pricingPending] = useActionState<
    ActionState | undefined,
    FormData
  >(publishPricingScheduleAction, undefined);

  const [hoursState, hoursAction, hoursPending] = useActionState<ActionState | undefined, FormData>(
    updateOperatingHoursAction,
    undefined,
  );

  const [holidayState, holidayAction, holidayPending] = useActionState<
    ActionState | undefined,
    FormData
  >(upsertHolidayAction, undefined);

  const hoursMap = new Map(operatingHours.map((h) => [h.dayOfWeek, h]));

  return (
    <Tabs defaultValue="tarif" className="space-y-6">
      <TabsList>
        <TabsTrigger value="tarif">Tarif Harga per Jam</TabsTrigger>
        <TabsTrigger value="jam">Jam Operasional</TabsTrigger>
        <TabsTrigger value="libur">Daftar Hari Libur</TabsTrigger>
      </TabsList>

      <TabsContent value="tarif" className="space-y-6">
        <form
          action={pricingAction}
          className="space-y-5 rounded-2xl border border-blue-100 bg-white p-6 shadow-sm"
        >
          <div>
            <h2 className="text-lg font-bold text-slate-900">Terbitkan Tarif Baru</h2>
            <p className="text-sm text-slate-500">
              Perubahan tarif berlaku mulai tanggal yang dipilih dan tidak memengaruhi booking
              sebelumnya.
            </p>
          </div>

          <StatusBanner state={pricingState} />

          <input type="hidden" name="rulesJson" value={JSON.stringify(draftRules)} />

          <div className="grid gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="dayType">Kategori Hari</FieldLabel>
              <select
                id="dayType"
                name="dayType"
                value={dayType}
                onChange={(e) => setDayType(e.target.value as 'ALL' | DayType)}
                className="h-10 w-full rounded-xl border border-input bg-background px-3 text-sm"
              >
                <option value="ALL">Semua Hari (Weekday, Weekend &amp; Hari Libur Sama)</option>
                <option value="WEEKDAY">Hari Kerja (Senin–Jumat)</option>
                <option value="WEEKEND">Akhir Pekan (Sabtu–Minggu)</option>
                <option value="HOLIDAY">Hari Libur Nasional</option>
              </select>
            </Field>

            <Field>
              <FieldLabel htmlFor="effectiveFrom">Berlaku Mulai Tanggal</FieldLabel>
              <Input
                id="effectiveFrom"
                name="effectiveFrom"
                type="date"
                required
                value={effectiveFrom}
                onChange={(e) => setEffectiveFrom(e.target.value)}
              />
            </Field>
          </div>

          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-medium text-slate-700">Segmen Jam &amp; Tarif</span>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setDayType('WEEKDAY');
                    setDraftRules([
                      {
                        label: 'Pagi',
                        isPeak: false,
                        startTime: '07:00',
                        endTime: '14:00',
                        pricePerHour: 325000,
                      },
                      {
                        label: 'Sore',
                        isPeak: false,
                        startTime: '14:00',
                        endTime: '17:00',
                        pricePerHour: 425000,
                      },
                      {
                        label: 'Malam',
                        isPeak: true,
                        startTime: '17:00',
                        endTime: '24:00',
                        pricePerHour: 525000,
                      },
                    ]);
                  }}
                >
                  Preset Weekday
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setDayType('WEEKEND');
                    setDraftRules([
                      {
                        label: 'Pagi',
                        isPeak: false,
                        startTime: '07:00',
                        endTime: '14:00',
                        pricePerHour: 350000,
                      },
                      {
                        label: 'Sore',
                        isPeak: false,
                        startTime: '14:00',
                        endTime: '17:00',
                        pricePerHour: 450000,
                      },
                      {
                        label: 'Malam',
                        isPeak: true,
                        startTime: '17:00',
                        endTime: '24:00',
                        pricePerHour: 550000,
                      },
                    ]);
                  }}
                >
                  Preset Weekend / Libur
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setDraftRules((prev) => [
                      ...prev,
                      {
                        label: 'Segmen Baru',
                        isPeak: false,
                        startTime: '07:00',
                        endTime: '12:00',
                        pricePerHour: 500000,
                      },
                    ])
                  }
                >
                  + Tambah Segmen
                </Button>
              </div>
            </div>

            {draftRules.map((rule, idx) => (
              <div
                key={idx}
                className="grid gap-3 rounded-lg border border-slate-200 p-3 sm:grid-cols-5 items-end"
              >
                <Field>
                  <FieldLabel>Label</FieldLabel>
                  <Input
                    value={rule.label}
                    onChange={(e) =>
                      setDraftRules((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, label: e.target.value } : r)),
                      )
                    }
                  />
                </Field>
                <Field>
                  <FieldLabel>Mulai (HH:00)</FieldLabel>
                  <Input
                    value={rule.startTime}
                    onChange={(e) =>
                      setDraftRules((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, startTime: e.target.value } : r)),
                      )
                    }
                  />
                </Field>
                <Field>
                  <FieldLabel>Selesai (HH:00)</FieldLabel>
                  <Input
                    value={rule.endTime}
                    onChange={(e) =>
                      setDraftRules((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, endTime: e.target.value } : r)),
                      )
                    }
                  />
                </Field>
                <Field>
                  <FieldLabel>Harga / Jam (Rp)</FieldLabel>
                  <Input
                    type="number"
                    min={1000}
                    step={1000}
                    value={rule.pricePerHour}
                    onChange={(e) =>
                      setDraftRules((prev) =>
                        prev.map((r, i) =>
                          i === idx ? { ...r, pricePerHour: Number(e.target.value) } : r,
                        ),
                      )
                    }
                  />
                </Field>
                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
                    <input
                      type="checkbox"
                      checked={rule.isPeak}
                      onChange={(e) =>
                        setDraftRules((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, isPeak: e.target.checked } : r)),
                        )
                      }
                    />
                    Jam Ramai
                  </label>
                  {draftRules.length > 1 && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setDraftRules((prev) => prev.filter((_, i) => i !== idx))}
                    >
                      Hapus
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <Button type="submit" disabled={pricingPending}>
            {pricingPending ? 'Menyimpan...' : 'Simpan Jadwal Tarif'}
          </Button>
        </form>

        <div className="overflow-hidden rounded-2xl border border-blue-100 bg-white shadow-sm">
          <Table>
            <TableHeader className="bg-slate-50/80">
              <TableRow>
                <TableHead>Kategori Hari</TableHead>
                <TableHead>Label</TableHead>
                <TableHead>Rentang Jam</TableHead>
                <TableHead>Harga / Jam</TableHead>
                <TableHead>Berlaku</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {pricingRules.map((rule) => (
                <TableRow key={rule.id} className="hover:bg-blue-50/30">
                  <TableCell className="font-semibold text-slate-900">
                    {getDayTypeLabel(rule.dayType)}
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <span>{rule.label ?? '-'}</span>
                      {rule.isPeak && <Badge variant="secondary">Tarif Malam</Badge>}
                    </div>
                  </TableCell>
                  <TableCell className="font-mono text-sm">
                    {rule.startTime.slice(0, 5)} –{' '}
                    {rule.endTime.startsWith('24:') ? '00:00' : rule.endTime.slice(0, 5)}
                  </TableCell>
                  <TableCell className="font-medium">
                    Rp{rule.pricePerHour.toLocaleString('id-ID')}
                  </TableCell>
                  <TableCell className="text-sm text-slate-600">
                    {rule.validFrom} s/d {rule.validTo ?? 'seterusnya'}
                  </TableCell>
                  <TableCell>
                    <Badge variant={rule.isActive ? 'default' : 'outline'}>
                      {rule.isActive ? 'Aktif' : 'Nonaktif'}
                    </Badge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </TabsContent>

      <TabsContent value="jam">
        <form
          action={hoursAction}
          className="space-y-4 rounded-xl border border-blue-100 bg-white p-6 shadow-sm"
        >
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Jam Operasional Mingguan</h2>
            <p className="text-sm text-slate-500">
              Gunakan format jam bulat. Nilai batas slot akhir <strong>24:00</strong> berarti{' '}
              <strong>Close Order 23:00 WIB</strong> (slot mulai 07:00–23:00; slot bermain terakhir
              pukul <strong>23:00 – 00:00 WIB</strong>).
            </p>
          </div>

          <StatusBanner state={hoursState} />

          <div className="divide-y divide-slate-100">
            {DAY_NAMES.map((dayName, dayIdx) => {
              const current = hoursMap.get(dayIdx);
              return (
                <div key={dayIdx} className="grid gap-4 py-3 sm:grid-cols-4 items-center">
                  <span className="font-medium text-slate-800">{dayName}</span>
                  <label className="flex items-center gap-2 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      name={`isOpen_${dayIdx}`}
                      defaultChecked={current?.isOpen ?? true}
                    />
                    Buka
                  </label>
                  <Input
                    name={`openTime_${dayIdx}`}
                    defaultValue={current?.openTime.slice(0, 5) ?? '07:00'}
                    aria-label={`Jam buka ${dayName}`}
                  />
                  <Input
                    name={`closeTime_${dayIdx}`}
                    defaultValue={current?.closeTime.slice(0, 5) ?? '24:00'}
                    aria-label={`Jam tutup ${dayName}`}
                  />
                </div>
              );
            })}
          </div>

          <Button type="submit" disabled={hoursPending}>
            {hoursPending ? 'Menyimpan...' : 'Simpan Jam Operasional'}
          </Button>
        </form>
      </TabsContent>

      <TabsContent value="libur" className="space-y-6">
        <form
          action={holidayAction}
          className="space-y-4 rounded-2xl border border-blue-100 bg-white p-6 shadow-sm"
        >
          <h2 className="text-lg font-bold text-slate-900">Tambah Hari Libur</h2>
          <StatusBanner state={holidayState} />
          <div className="grid gap-4 sm:grid-cols-3 items-end">
            <Field>
              <FieldLabel htmlFor="holidayDate">Tanggal</FieldLabel>
              <Input id="holidayDate" name="holidayDate" type="date" required />
            </Field>
            <Field>
              <FieldLabel htmlFor="holidayName">Nama Hari Libur</FieldLabel>
              <Input
                id="holidayName"
                name="name"
                type="text"
                required
                placeholder="Contoh: Hari Kemerdekaan RI"
              />
            </Field>
            <Button type="submit" className="rounded-xl" disabled={holidayPending}>
              {holidayPending ? 'Menyimpan...' : 'Tambah Hari Libur'}
            </Button>
          </div>
        </form>

        <div className="overflow-hidden rounded-2xl border border-blue-100 bg-white shadow-sm">
          <Table>
            <TableHeader className="bg-slate-50/80">
              <TableRow>
                <TableHead>Tanggal</TableHead>
                <TableHead>Nama</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Aksi</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {holidays.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={4} className="py-6 text-center text-slate-500">
                    Belum ada daftar hari libur.
                  </TableCell>
                </TableRow>
              ) : (
                holidays.map((h) => (
                  <TableRow key={h.id}>
                    <TableCell className="font-mono text-sm">{h.holidayDate}</TableCell>
                    <TableCell className="font-medium">{h.name}</TableCell>
                    <TableCell>
                      <Badge variant={h.isActive ? 'default' : 'outline'}>
                        {h.isActive ? 'Aktif' : 'Nonaktif'}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <form action={deleteHolidayAction}>
                        <input type="hidden" name="id" value={h.id} />
                        <Button type="submit" size="sm" variant="outline">
                          Hapus
                        </Button>
                      </form>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </TabsContent>
    </Tabs>
  );
}
