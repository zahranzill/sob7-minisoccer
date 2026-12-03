import { test, expect } from '@playwright/test';

test.describe('Alur 2 & 3: Back-office Admin (Walk-in + Hari Bermain Check-in & Pelunasan)', () => {
  test('admin walk-in -> check-in & pelunasan tunai, serta responsivitas mobile', async ({
    page,
  }) => {
    // Cek responsivitas mobile pada /jadwal
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/jadwal');
    const menuBtn = page.getByRole('button', { name: /Buka menu Publik/i });
    await expect(menuBtn).toBeVisible();
    await menuBtn.click();
    await expect(page.getByRole('dialog', { name: /Menu navigasi Publik/i })).toBeVisible();

    // Kembali ke ukuran desktop dan masuk sebagai admin
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/masuk');
    await page.fill('input[name="phone"]', '081100000002');
    await page.fill('input[name="password"]', 'Sob7Admin123');
    await page.getByRole('button', { name: 'Masuk' }).click();

    await expect(page).toHaveURL(/\/admin/);

    // Alur 2: Walk-in oleh admin
    await page.goto('/admin/booking/baru');
    await page.fill('#walkinPhone', '081355551111');
    await page.fill('#walkinName', 'Tim Walkin E2E');

    const firstAvail = page.locator('button:not([disabled])').filter({ hasText: ':00' }).first();
    const hasSlot = (await firstAvail.count()) > 0;
    test.skip(!hasSlot, 'Tidak ada slot tersedia untuk walk-in pada hari ini.');

    await firstAvail.click();
    await page.getByRole('button', { name: /Tunai di Kasir/i }).click();
    await page.getByRole('button', { name: /Bayar DP/i }).click();
    await page.getByRole('button', { name: /Simpan & Konfirmasi Booking di Tempat/i }).click();

    await expect(page).toHaveURL(/\/admin\/booking\/([23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6,8})/);
    const urlMatch = page
      .url()
      .match(/\/admin\/booking\/([23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6,8})/);
    const bookingCode = urlMatch?.[1] ?? '';
    expect(bookingCode.length).toBeGreaterThanOrEqual(6);

    // Alur 3: Hari bermain — check-in dan pelunasan tunai
    await page.goto(`/admin/checkin?q=${encodeURIComponent(bookingCode)}`);
    await expect(page.locator('body')).toContainText(bookingCode);
    await page
      .getByRole('button', { name: /Proses Pelunasan \/ Check-in/i })
      .first()
      .click();
    await page.getByRole('button', { name: /Catat Pelunasan .* & Check-in/i }).click();

    await expect(page.locator('body')).toContainText('CHECKED_IN');
    await expect(page.locator('body')).toContainText('PAID');
  });
});
