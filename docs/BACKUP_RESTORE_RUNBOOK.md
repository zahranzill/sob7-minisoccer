# Runbook Pencadangan & Pemulihan Database Lokal (`pg_dump` & `pg_restore`)

Runbook ini digunakan untuk mencadangkan dan menguji pemulihan database PostgreSQL **secara lokal** (`docker-compose.yml` container `sob7-postgres`).

---

## 1. Pencadangan (`pg_dump`)

Pastikan container PostgreSQL lokal berjalan (`docker compose up -d`), lalu jalankan:

### Menggunakan skrip proyek

```powershell
npm run db:backup
```

### Atau perintah manual

```bash
mkdir -p backups
docker exec sob7-postgres pg_dump -U sob7 -d sob7_mini_soccer -Fc -f /tmp/sob7_local.dump
docker cp sob7-postgres:/tmp/sob7_local.dump backups/sob7_local.dump
```

Format custom (`-Fc`) menghasilkan arsip terkompresi yang mendukung `pg_restore --clean`.

---

## 2. Pemulihan (`pg_restore`) & Uji Restore

Untuk menguji bahwa arsip dapat dipulihkan secara penuh (termasuk ekstensi `btree_gist`, constraint `no_overlapping_bookings`, role RLS, dan trigger `audit_logs`):

### Menggunakan skrip proyek

```powershell
npm run db:restore
```

### Atau perintah manual

```bash
docker cp backups/sob7_local.dump sob7-postgres:/tmp/sob7_local.dump
docker exec sob7-postgres pg_restore -U sob7 -d sob7_mini_soccer --clean --if-exists --no-owner /tmp/sob7_local.dump
```

---

## 3. Verifikasi Integritas Pasca-Restore

Jalankan kueri pengecekan berikut di `psql` setelah restore:

```sql
-- 1. Cek jumlah data tabel inti
SELECT
  (SELECT count(*) FROM users) AS users_count,
  (SELECT count(*) FROM venue_settings) AS settings_count,
  (SELECT count(*) FROM bookings) AS bookings_count,
  (SELECT count(*) FROM payments) AS payments_count,
  (SELECT count(*) FROM audit_logs) AS audit_logs_count;

-- 2. Pastikan constraint anti-overlap dan trigger append-only aktif
SELECT conname FROM pg_constraint WHERE conname IN ('no_overlapping_bookings', 'booking_hourly_slot');
SELECT tgname FROM pg_trigger WHERE tgname = 'trg_audit_logs_immutable';
```

## 4. Status Bukti Uji Restore di Lingkungan Kerja Saat Ini

- Pada mesin host Windows tempat pengembangan saat ini, `docker`, `psql`, dan `pg_dump` belum terpasang sehingga eksekusi langsung `npm run db:backup` / `npm run db:restore` serta `npm run test:db` belum dapat dijalankan dari sesi ini.
- Setelah Docker Desktop & container `sob7-postgres` dinyalakan pada mesin lokal developer/QA, jalankan urutan berikut untuk memperoleh bukti uji lengkap:
  1. `docker compose up -d`
  2. `npm run db:migrate && npm run db:seed`
  3. `npm run db:backup`
  4. `npm run db:restore`
  5. `npm run test:db`
