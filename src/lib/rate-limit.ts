export class FixedWindowRateLimiter {
  private readonly buckets = new Map<string, { count: number; resetAtMs: number }>();

  constructor(
    private readonly maxRequests: number,
    private readonly windowMs: number,
    private readonly maxBuckets = 10_000,
    private readonly nowFn: () => number = () => Date.now(),
  ) {}

  consume(key: string): { allowed: boolean; remaining: number; retryAfterSeconds: number } {
    const now = this.nowFn();
    const existing = this.buckets.get(key);

    if (!existing || existing.resetAtMs <= now) {
      if (this.buckets.size >= this.maxBuckets) {
        this.pruneExpired(now);
      }
      this.buckets.set(key, { count: 1, resetAtMs: now + this.windowMs });
      return {
        allowed: true,
        remaining: Math.max(0, this.maxRequests - 1),
        retryAfterSeconds: Math.ceil(this.windowMs / 1000),
      };
    }

    if (existing.count >= this.maxRequests) {
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAtMs - now) / 1000)),
      };
    }

    existing.count += 1;
    return {
      allowed: true,
      remaining: Math.max(0, this.maxRequests - existing.count),
      retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAtMs - now) / 1000)),
    };
  }

  private pruneExpired(now: number) {
    for (const [key, entry] of this.buckets.entries()) {
      if (entry.resetAtMs <= now) {
        this.buckets.delete(key);
      }
    }
  }
}

// 10 pendaftaran per IP per 15 menit
export const registerIpRateLimiter = new FixedWindowRateLimiter(10, 15 * 60_000);

// 300 percobaan pembuatan booking per IP per menit (melindungi dari flood tanpa mengganggu NAT/uji beban)
export const bookingIpRateLimiter = new FixedWindowRateLimiter(300, 60_000);
