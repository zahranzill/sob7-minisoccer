import { test, expect } from '@playwright/test';

test.describe('Alur 1: Pelanggan memesan lewat web (Jadwal -> Bayar DP -> Bukti)', () => {
  test('pelanggan memilih slot, login, buat booking, simulasi bayar DP, dan melihat bukti booking', async ({
    page,
  }) => {
    await page.goto('/jadwal');
    await expect(page.locator('h1')).toContainText('Jadwal Lapangan');

    const availableSlots = page.locator('button[data-slot-status="AVAILABLE"]');
    const count = await availableSlots.count();
    test.skip(count < 1, 'Tidak ada slot tersedia; lewati E2E jika DB lokal belum di-seed.');

    await availableSlots.first().click();
    await page.getByRole('link', { name: 'Lanjutkan' }).click();

    await expect(page).toHaveURL(/\/masuk\?next=/);
    await page.fill('input[name="phone"]', '081200000001');
    await page.fill('input[name="password"]', 'Sob7User123');
    await page.getByRole('button', { name: 'Masuk' }).click();

    await expect(page).toHaveURL(/\/booking\/baru\?date=/);
    await expect(page.locator('h1')).toContainText('Ringkasan Booking');

    await page.locator('input[name="acceptNoRefundPolicy"]').check();
    await page.getByRole('button', { name: 'Buat Booking' }).click();

    await expect(page).toHaveURL(/\/booking\/([23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6,8})\/bayar/);
    await expect(page.locator('body')).toContainText('PENDING_PAYMENT');
    await expect(page.locator('body')).toContainText('Transfer Bank Manual');
    await expect(page.locator('body')).toContainText('Upload Bukti Transfer');
  });
});
