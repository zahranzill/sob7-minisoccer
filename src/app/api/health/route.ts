import { NextResponse } from 'next/server';
import { logger } from '@/lib/logger';

export async function GET() {
  logger.debug('Healthcheck requested');
  return NextResponse.json({ status: 'ok', timestamp: new Date().toISOString() });
}
