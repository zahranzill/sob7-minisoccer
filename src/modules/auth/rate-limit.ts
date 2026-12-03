import type { Pool } from 'pg';
import { getAppPool } from '@/db/pool';

export const LOGIN_RATE_LIMIT = {
  maxPerPhone: 5,
  maxPerIp: 15,
  windowMinutes: 15,
} as const;

export interface RateLimitCheckResult {
  allowed: boolean;
  reason?: 'phone' | 'ip';
}

export interface LoginRateLimiter {
  checkLimit(normalizedPhone: string, ipAddress: string): Promise<RateLimitCheckResult>;
  recordFailure(normalizedPhone: string, ipAddress: string): Promise<void>;
  clearPhoneFailures(normalizedPhone: string): Promise<void>;
}

export class DbLoginRateLimiter implements LoginRateLimiter {
  constructor(private readonly pool: Pool = getAppPool()) {}

  async checkLimit(normalizedPhone: string, ipAddress: string): Promise<RateLimitCheckResult> {
    const windowParam = `${LOGIN_RATE_LIMIT.windowMinutes} minutes`;
    const res = await this.pool.query<{ phone_count: number; ip_count: number }>(
      `SELECT
        (SELECT count(*)::int FROM login_attempts
         WHERE scope = 'phone' AND key = $1 AND attempted_at >= now() - $3::interval) AS phone_count,
        (SELECT count(*)::int FROM login_attempts
         WHERE scope = 'ip' AND key = $2 AND attempted_at >= now() - $3::interval) AS ip_count`,
      [normalizedPhone, ipAddress, windowParam],
    );

    const row = res.rows[0];
    if ((row?.phone_count ?? 0) >= LOGIN_RATE_LIMIT.maxPerPhone) {
      return { allowed: false, reason: 'phone' };
    }
    if ((row?.ip_count ?? 0) >= LOGIN_RATE_LIMIT.maxPerIp) {
      return { allowed: false, reason: 'ip' };
    }
    return { allowed: true };
  }

  async recordFailure(normalizedPhone: string, ipAddress: string): Promise<void> {
    await this.pool.query(
      `INSERT INTO login_attempts (scope, key)
       VALUES ('phone', $1), ('ip', $2)`,
      [normalizedPhone, ipAddress],
    );
  }

  async clearPhoneFailures(normalizedPhone: string): Promise<void> {
    await this.pool.query(`DELETE FROM login_attempts WHERE scope = 'phone' AND key = $1`, [
      normalizedPhone,
    ]);
  }
}

export class MemoryLoginRateLimiter implements LoginRateLimiter {
  private readonly phoneAttempts = new Map<string, number[]>();
  private readonly ipAttempts = new Map<string, number[]>();

  constructor(private readonly nowFn: () => number = () => Date.now()) {}

  private prune(bucket: Map<string, number[]>, key: string, now: number): number[] {
    const cutoff = now - LOGIN_RATE_LIMIT.windowMinutes * 60 * 1000;
    const recent = (bucket.get(key) ?? []).filter((ts) => ts >= cutoff);
    if (recent.length > 0) {
      bucket.set(key, recent);
    } else {
      bucket.delete(key);
    }
    return recent;
  }

  async checkLimit(normalizedPhone: string, ipAddress: string): Promise<RateLimitCheckResult> {
    const now = this.nowFn();
    const phoneCount = this.prune(this.phoneAttempts, normalizedPhone, now).length;
    if (phoneCount >= LOGIN_RATE_LIMIT.maxPerPhone) {
      return { allowed: false, reason: 'phone' };
    }
    const ipCount = this.prune(this.ipAttempts, ipAddress, now).length;
    if (ipCount >= LOGIN_RATE_LIMIT.maxPerIp) {
      return { allowed: false, reason: 'ip' };
    }
    return { allowed: true };
  }

  async recordFailure(normalizedPhone: string, ipAddress: string): Promise<void> {
    const now = this.nowFn();
    const phoneRecent = this.prune(this.phoneAttempts, normalizedPhone, now);
    phoneRecent.push(now);
    this.phoneAttempts.set(normalizedPhone, phoneRecent);

    const ipRecent = this.prune(this.ipAttempts, ipAddress, now);
    ipRecent.push(now);
    this.ipAttempts.set(ipAddress, ipRecent);
  }

  async clearPhoneFailures(normalizedPhone: string): Promise<void> {
    this.phoneAttempts.delete(normalizedPhone);
  }
}
