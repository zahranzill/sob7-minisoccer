import { describe, it, expect } from 'vitest';
import pino from 'pino';
import { Writable } from 'node:stream';
import { sanitizeAuditPayload } from '@/lib/audit';
import { REDACT_PATHS } from '@/lib/logger';
import { FixedWindowRateLimiter } from '@/lib/rate-limit';
import { buildSecurityHeaders, verifySameOriginRequest } from '@/lib/security';

describe('Phase 9 Hardening — Security Headers, CSRF, Rate Limit & Log Redaction', () => {
  it('builds CSP, X-Frame-Options, nosniff, Referrer-Policy, Permissions-Policy, and HSTS only in production', () => {
    const devHeaders = buildSecurityHeaders(false);
    const devMap = new Map(devHeaders.map((h) => [h.key, h.value]));

    expect(devMap.get('Content-Security-Policy')).toContain("frame-ancestors 'none'");
    expect(devMap.get('Content-Security-Policy')).toContain("'unsafe-eval'");
    expect(devMap.get('X-Frame-Options')).toBe('DENY');
    expect(devMap.get('X-Content-Type-Options')).toBe('nosniff');
    expect(devMap.get('Referrer-Policy')).toBe('strict-origin-when-cross-origin');
    expect(devMap.get('Permissions-Policy')).toContain('camera=()');
    expect(devMap.has('Strict-Transport-Security')).toBe(false);

    const prodHeaders = buildSecurityHeaders(true);
    const prodMap = new Map(prodHeaders.map((h) => [h.key, h.value]));
    expect(prodMap.get('Content-Security-Policy')).not.toContain("'unsafe-eval'");
    expect(prodMap.get('Strict-Transport-Security')).toContain('max-age=31536000');
  });

  it('verifies same-origin requests and blocks cross-site/null-origin requests (CSRF)', () => {
    const validReq = new Request('http://localhost:3000/api/bookings', {
      method: 'POST',
      headers: {
        host: 'localhost:3000',
        origin: 'http://localhost:3000',
      },
    });
    expect(verifySameOriginRequest(validReq)).toBe(true);

    const crossOriginReq = new Request('http://localhost:3000/api/bookings', {
      method: 'POST',
      headers: {
        host: 'localhost:3000',
        origin: 'https://evil.example.com',
      },
    });
    expect(verifySameOriginRequest(crossOriginReq)).toBe(false);

    const nullOriginReq = new Request('http://localhost:3000/api/bookings', {
      method: 'POST',
      headers: {
        host: 'localhost:3000',
        origin: 'null',
      },
    });
    expect(verifySameOriginRequest(nullOriginReq)).toBe(false);

    const crossSiteFetch = new Request('http://localhost:3000/api/bookings', {
      method: 'POST',
      headers: {
        host: 'localhost:3000',
        'sec-fetch-site': 'cross-site',
      },
    });
    expect(verifySameOriginRequest(crossSiteFetch)).toBe(false);
  });

  it('enforces sliding/fixed window rate limits cleanly and resets after window expires', () => {
    let fakeNow = 1_000_000;
    const limiter = new FixedWindowRateLimiter(3, 60_000, 100, () => fakeNow);

    expect(limiter.consume('198.51.100.1').allowed).toBe(true);
    expect(limiter.consume('198.51.100.1').allowed).toBe(true);
    expect(limiter.consume('198.51.100.1').allowed).toBe(true);
    expect(limiter.consume('198.51.100.1').allowed).toBe(false);
    expect(limiter.consume('198.51.100.2').allowed).toBe(true);

    fakeNow += 61_000;
    expect(limiter.consume('198.51.100.1').allowed).toBe(true);
  });

  it('redacts passwords, tokens, secrets, cookies, and signatures from logs and audit payloads', () => {
    const chunks: string[] = [];
    const sink = new Writable({
      write(chunk, _enc, cb) {
        chunks.push(chunk.toString());
        cb();
      },
    });

    const testLogger = pino(
      {
        level: 'info',
        redact: {
          paths: REDACT_PATHS,
          censor: '[REDACTED]',
        },
      },
      sink,
    );

    testLogger.info(
      {
        password: 'MySecretPassword123',
        nested: { temporaryPassword: 'TempPass99', rawToken: 'tok-abc-123' },
        headers: {
          authorization: 'Bearer top-secret',
          cookie: 'sob7_session=secret',
          'x-mock-signature': 'hmac-deadbeef',
        },
      },
      'Sensitive test payload',
    );

    const logged = chunks.join('');
    expect(logged).not.toContain('MySecretPassword123');
    expect(logged).not.toContain('TempPass99');
    expect(logged).not.toContain('tok-abc-123');
    expect(logged).not.toContain('Bearer top-secret');
    expect(logged).not.toContain('sob7_session=secret');
    expect(logged).toContain('[REDACTED]');

    const sanitized = sanitizeAuditPayload({
      password: 'hidden',
      secret: 'hidden-secret',
      signature_key: 'sig-123',
      bookingCode: 'ABCD23',
    });
    expect(sanitized).toEqual({ bookingCode: 'ABCD23' });
  });
});
