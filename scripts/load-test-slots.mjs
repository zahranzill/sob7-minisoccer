/**
 * Skrip uji beban lokal untuk membuktikan anti double-booking di bawah konkurensi tinggi.
 *
 * Contoh pemakaian (pastikan app/DB lokal menyala):
 *   node scripts/load-test-slots.mjs --mode=http --requests=150 --date=2026-12-15 --hour=19
 *   node scripts/load-test-slots.mjs --mode=db --requests=150 --date=2026-12-15 --hour=20
 */
import { performance } from 'node:perf_hooks';

function parseArgs(argv) {
  const args = {
    mode: 'http',
    baseUrl: 'http://localhost:3000',
    requests: 150,
    date: new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10),
    hour: 19,
    phone: '081200000001',
    password: 'Sob7User123',
  };

  for (const token of argv) {
    const [rawKey, rawVal] = token.split('=');
    const key = rawKey?.replace(/^--/, '');
    if (!key || rawVal === undefined) continue;
    if (key === 'mode') args.mode = rawVal;
    if (key === 'baseUrl') args.baseUrl = rawVal;
    if (key === 'requests') args.requests = Math.max(10, Number(rawVal) || 150);
    if (key === 'date') args.date = rawVal;
    if (key === 'hour') args.hour = Number(rawVal);
    if (key === 'phone') args.phone = rawVal;
    if (key === 'password') args.password = rawVal;
  }
  return args;
}

function summarizeLatencies(durations) {
  const sorted = [...durations].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  const p95Idx = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95));
  return {
    minMs: Number((sorted[0] ?? 0).toFixed(2)),
    avgMs: Number((sum / Math.max(1, sorted.length)).toFixed(2)),
    p95Ms: Number((sorted[p95Idx] ?? 0).toFixed(2)),
    maxMs: Number((sorted[sorted.length - 1] ?? 0).toFixed(2)),
  };
}

async function runHttpLoadTest(opts) {
  const loginRes = await fetch(`${opts.baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone: opts.phone, password: opts.password }),
  });

  if (!loginRes.ok) {
    throw new Error(`Login gagal (${loginRes.status}): ${await loginRes.text()}`);
  }

  const rawSetCookie = loginRes.headers.get('set-cookie') ?? '';
  const cookieHeader = rawSetCookie.split(';')[0];
  if (!cookieHeader) {
    throw new Error('Cookie sesi tidak diterima dari /api/auth/login');
  }

  const payload = JSON.stringify({
    date: opts.date,
    startHour: opts.hour,
    hours: 1,
    paymentChoice: 'DP',
    acceptNoRefundPolicy: true,
  });

  const t0 = performance.now();
  const results = await Promise.all(
    Array.from({ length: opts.requests }, async () => {
      const start = performance.now();
      const res = await fetch(`${opts.baseUrl}/api/bookings`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: cookieHeader,
        },
        body: payload,
      });
      const durationMs = performance.now() - start;
      return { status: res.status, durationMs };
    }),
  );
  const totalMs = performance.now() - t0;

  const created = results.filter((r) => r.status === 201).length;
  const conflicts = results.filter((r) => r.status === 409).length;
  const unexpected = results.filter((r) => r.status !== 201 && r.status !== 409);

  console.log(
    JSON.stringify(
      {
        mode: 'http',
        target: `${opts.baseUrl}/api/bookings`,
        slot: `${opts.date} ${String(opts.hour).padStart(2, '0')}:00 WIB`,
        requests: opts.requests,
        created201: created,
        slotTaken409: conflicts,
        unexpectedCount: unexpected.length,
        totalDurationMs: Number(totalMs.toFixed(2)),
        latency: summarizeLatencies(results.map((r) => r.durationMs)),
      },
      null,
      2,
    ),
  );

  if (created !== 1 || conflicts !== opts.requests - 1) {
    process.exitCode = 1;
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.mode !== 'http') {
    console.error('Gunakan --mode=http terhadap server lokal http://localhost:3000.');
    process.exitCode = 1;
    return;
  }
  await runHttpLoadTest(opts);
}

main().catch((err) => {
  console.error('Load test gagal dijalankan:', err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
