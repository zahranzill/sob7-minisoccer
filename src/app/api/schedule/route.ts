import { NextResponse } from 'next/server';
import { getJakartaParts } from '@/modules/booking/pricing';
import { getDayScheduleFromDb } from '@/modules/booking/schedule';

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const rawDate = searchParams.get('date');
  const date =
    rawDate && ISO_DATE_REGEX.test(rawDate) ? rawDate : getJakartaParts(new Date()).localDate;

  const schedule = await getDayScheduleFromDb(date);
  return NextResponse.json(schedule, {
    headers: {
      'Cache-Control': 'no-store',
    },
  });
}
