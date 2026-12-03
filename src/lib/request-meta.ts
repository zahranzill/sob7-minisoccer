import { headers } from 'next/headers';

export interface RequestMetadata {
  ipAddress: string;
  userAgent: string | null;
}

export function extractIpFromHeaders(hdrs: Headers): string {
  const forwarded = hdrs.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  const realIp = hdrs.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  return 'unknown';
}

export async function getRequestMetadata(): Promise<RequestMetadata> {
  const hdrs = await headers();
  return {
    ipAddress: extractIpFromHeaders(hdrs),
    userAgent: hdrs.get('user-agent'),
  };
}
