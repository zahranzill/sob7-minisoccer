import { test, expect } from '@playwright/test';

const publicRoutes = ['/', '/jadwal', '/masuk', '/daftar', '/kebijakan'];

const protectedRoutes = [
  '/booking/baru',
  '/booking/SOB7ABC/bayar',
  '/booking/SOB7ABC',
  '/akun/booking',
  '/akun/profil',
  '/admin',
  '/admin/jadwal',
  '/admin/booking',
  '/admin/booking/baru',
  '/admin/booking/SOB7ABC',
  '/admin/checkin',
  '/admin/pelanggan',
  '/admin/laporan',
  '/admin/pengaturan/harga',
  '/admin/pengaturan/dp',
  '/admin/pengaturan/venue',
  '/admin/akun',
];

test.describe('Public and protected route checks', () => {
  for (const route of publicRoutes) {
    test(`public route ${route} returns HTTP 200 and renders heading`, async ({ page }) => {
      const response = await page.goto(route);
      expect(response?.status()).toBe(200);
      await expect(page.locator('h1')).toBeVisible();
    });
  }

  for (const route of protectedRoutes) {
    test(`protected route ${route} redirects unauthenticated visitors to /masuk`, async ({
      page,
    }) => {
      await page.goto(route);
      await expect(page).toHaveURL(/\/masuk\?next=/);
    });
  }

  test('GET /api/health returns ok', async ({ request }) => {
    const response = await request.get('/api/health');
    expect(response.status()).toBe(200);
    const body = await response.json();
    expect(body.status).toBe('ok');
  });
});
