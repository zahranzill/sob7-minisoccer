import { describe, it, expect, vi, beforeEach } from 'vitest';

const mocks = vi.hoisted(() => ({
  authenticateUser: vi.fn(),
  registerCustomer: vi.fn(),
  setSessionCookie: vi.fn(),
  redirectTargets: [] as string[],
}));

vi.mock('next/headers', () => ({
  headers: async () => new Headers({ 'x-forwarded-for': '203.0.113.7' }),
}));

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    mocks.redirectTargets.push(url);
    const err = new Error('NEXT_REDIRECT') as Error & { digest: string };
    err.digest = `NEXT_REDIRECT;replace;${url};307;`;
    throw err;
  },
}));

vi.mock('@/modules/auth/session', () => ({
  setSessionCookie: mocks.setSessionCookie,
  readSessionCookie: vi.fn().mockResolvedValue(null),
  revokeSessionByToken: vi.fn(),
  clearSessionCookie: vi.fn(),
}));

vi.mock('@/modules/auth/service', () => ({
  authenticateUser: mocks.authenticateUser,
  registerCustomer: mocks.registerCustomer,
  changeOwnPassword: vi.fn(),
  updateOwnProfile: vi.fn(),
  adminResetCustomerPassword: vi.fn(),
  adminDeleteCustomerAccount: vi.fn(),
}));

import { loginAction, registerAction } from '@/modules/auth/actions';

function makeLoginFormData(overrides: Record<string, string> = {}): FormData {
  const fd = new FormData();
  fd.set('phone', overrides.phone ?? '085222233444');
  fd.set('password', overrides.password ?? 'Sob7Owner123');
  if (overrides.next) {
    fd.set('next', overrides.next);
  }
  return fd;
}

describe('loginAction & registerAction production error resilience', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.redirectTargets.length = 0;
  });

  it('returns actionable ActionState error instead of throwing when SESSION_SECRET or DATABASE_URL is missing in production', async () => {
    mocks.authenticateUser.mockRejectedValueOnce(
      new Error('SESSION_SECRET wajib diganti pada lingkungan production'),
    );

    const res = await loginAction(undefined, makeLoginFormData());
    expect(res.ok).toBe(false);
    expect(res.error).toContain('DATABASE_URL dan SESSION_SECRET');
  });

  it('returns migration guidance when PostgreSQL returns 42P01 (missing auth tables)', async () => {
    const missingTableErr = Object.assign(new Error('relation "login_attempts" does not exist'), {
      code: '42P01',
    });
    mocks.authenticateUser.mockRejectedValueOnce(missingTableErr);

    const res = await loginAction(undefined, makeLoginFormData());
    expect(res.ok).toBe(false);
    expect(res.error).toContain('migrasi dan seed database');
  });

  it('returns SSL/connectivity guidance on remote database connection or SSL errors', async () => {
    const sslErr = Object.assign(new Error('self-signed certificate in certificate chain'), {
      code: 'SELF_SIGNED_CERT_IN_CHAIN',
    });
    mocks.registerCustomer.mockRejectedValueOnce(sslErr);

    const fd = new FormData();
    fd.set('name', 'Budi');
    fd.set('address', 'Garut');
    fd.set('phone', '081234567890');
    fd.set('phoneConfirm', '081234567890');
    fd.set('password', 'Sob7User123');
    fd.set('acceptPolicy', 'on');

    const res = await registerAction(undefined, fd);
    expect(res.ok).toBe(false);
    expect(res.error).toContain('DATABASE_URL dan pengaturan SSL');
  });

  it('propagates NEXT_REDIRECT cleanly after setting session cookie on valid login', async () => {
    mocks.authenticateUser.mockResolvedValueOnce({
      ok: true,
      user: {
        id: 'admin-1',
        phone: '+6281100000002',
        name: 'Admin SOB.7',
        address: null,
        role: 'admin',
        mustChangePassword: false,
        status: 'ACTIVE',
      },
      session: {
        rawToken: 'a'.repeat(64),
        expiresAt: new Date(Date.now() + 86_400_000),
      },
    });

    await expect(loginAction(undefined, makeLoginFormData())).rejects.toThrow('NEXT_REDIRECT');
    expect(mocks.setSessionCookie).toHaveBeenCalledTimes(1);
    expect(mocks.redirectTargets).toEqual(['/admin']);
  });
});
