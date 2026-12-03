# Daftar Fitur & Keputusan yang Sengaja Ditunda untuk Tahap Akhir

Dokumen ini mencatat hal-hal yang sengaja belum diaktifkan atau ditunda sampai keputusan operasional/bisnis difinalkan atau menjelang rilis produksi:

1. **Penetapan Angka Bisnis Resmi (`TODO-RAPAT`)**:
   - Tarif per jam resmi (weekday, weekend, jam ramai, hari libur), jam operasional final, persentase/nominal DP minimum, lama hold (`hold_minutes`), dan batas waktu pelunasan saat ini menggunakan data contoh seed. Pemilik venue (`owner`) dapat mengubahnya kapan saja lewat `/admin/pengaturan/harga` dan `/admin/pengaturan/dp`.
   - Konten legal final pada `/kebijakan` (teks resmi Syarat & Ketentuan, Kebijakan Privasi, dan Kebijakan DP/Tanpa Refund).
2. **Perbedaan Cakupan Laporan `admin` vs `owner`**:
   - Konfigurasi tunggal sudah tersedia di `src/modules/report/config.ts` (`REPORT_ROLE_SCOPES`). Saat ini keduanya disetel identik sampai manajemen memutuskan pembatasan laporan bagi kasir/admin.
3. **Notifikasi Otomatis ke Pelanggan (`src/modules/notification/`)**:
   - Pengiriman pengingat WhatsApp/Email otomatis (H-jam pelunasan, konfirmasi pembayaran, hold hampir habis) ditunda hingga gateway WhatsApp Business API / provider pesan dipilih. Saat ini tersedia tautan manual ke WhatsApp Admin/Pelanggan (`wa.me`).
4. **Pembayaran Gateway Produksi**:
   - Saat ini hanya tersedia `MockProvider` (dev-only) dan `MidtransProvider` mode **SANDBOX**. Switch ke kredensial produksi Midtrans dan registrasi endpoint webhook HTTPS dilakukan saat persiapan go-live.
5. **Ekspor Laporan ke PDF**:
   - Fase 8 menyediakan ekspor CSV dan Excel (`.xlsx` multi-sheet). Ekspor laporan periodik langsung ke PDF ditunda (pengguna tetap dapat mencetak bukti booking individual ke PDF lewat `Simpan PDF / Cetak`).
6. **Kode Promo & Diskon (`promo_codes`)**:
   - Skema tabel `promo_codes` sudah dibuat pada migrasi awal, namun antarmuka pengelolaan & penukaran promo sengaja ditunda untuk fase pengembangan berikutnya.
7. **Infrastruktur Hosting, CI/CD & Pemantauan Produksi**:
   - Sesuai arahan proyek lokal, penyiapan server produksi, SSL/TLS, manajemen rahasia produksi, dan deployment sengaja belum dikerjakan di fase ini.
