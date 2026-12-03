# Panduan Skema Database PostgreSQL — `sob7-mini-soccer`

Database menggunakan **PostgreSQL 16** dengan ekstensi `pgcrypto` dan `btree_gist` (didefinisikan pada `src/db/migrations/0001_extensions_and_types.sql` s/d `0008_payments_review_and_system_rls.sql`).

## 1. Peran Database (Least Privilege)

| Role              | Fungsi                                                | Hak Akses                                                                                                                           |
| ----------------- | ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `app_migrator`    | Menjalankan migrasi skema & objek DB                  | Pemilik/hak penuh DDL pada skema `public`                                                                                           |
| `app_rw`          | Runtime aplikasi Next.js (`DATABASE_URL`)             | `SELECT, INSERT, UPDATE, DELETE` operasional, **tanpa** `UPDATE/DELETE/TRUNCATE` pada `audit_logs`, tunduk pada RLS (`NOBYPASSRLS`) |
| `readonly_report` | Pelaporan & audit read-only (`DATABASE_READONLY_URL`) | `SELECT` saja (kolom `users` tanpa `password_hash`), membaca tabel operasional & `audit_logs`                                       |

Aplikasi selalu membungkus transaksi memakai `withDbContext()` (`set_config('app.current_user_id', ..., true)` + `set_config('app.current_user_role', ..., true)`) atau `withReadonlyQuery()` (`BEGIN READ ONLY`).

---

## 2. Daftar Tabel Utama

1. **`users`**: akun `customer`, `admin`, dan `owner`. Nomor HP unik berformat E.164 (`^\+[1-9][0-9]{7,14}$`), hash password Argon2id, flag `must_change_password`, `status` (`ACTIVE`/`INACTIVE`/`SUSPENDED`), dan `deleted_at`.
2. **`auth_sessions`**: token sesi SHA-256 (bukan token mentah), `expires_at`, `revoked_at`, IP & User-Agent.
3. **`login_attempts`**: pencatatan kegagalan login per `scope` (`phone`/`ip`) untuk rate limiting.
4. **`venue_settings`**: satu baris konfigurasi venue (nama, alamat, lat/lng, peta, foto, fasilitas, `whatsapp_number`, `timezone = 'Asia/Jakarta'`, `dp_mode`, `dp_min_percent`, `dp_min_amount`, `settlement_deadline_hours`, `hold_minutes`, `min_booking_hours`, `max_booking_hours`, `max_advance_days`, `policy_version`).
5. **`fields`**: satu baris lapangan utama (`id = 1`).
6. **`operating_hours`**: jam buka/tutup per hari (`day_of_week` `0..6`), jam bulat.
7. **`holidays`**: daftar tanggal hari libur (`holiday_date` unik) yang mengaktifkan tarif `HOLIDAY`.
8. **`blackouts`**: blokir slot lapangan (`start_at`, `end_at`, `reason`) yang mencegah booking baru.
9. **`pricing_rules`**: aturan tarif per jam integer (`day_type` `WEEKDAY`/`WEEKEND`/`HOLIDAY`, `start_time`, `end_time`, `valid_from`, `valid_to`, `label`, `is_peak`).
10. **`bookings`**:
    - `code` acak unik 6–8 karakter tanpa karakter membingungkan (`0`/`O`, `1`/`I`).
    - `time_range TSTZRANGE` dengan constraint:
      - `booking_hourly_slot`: batas awal & akhir wajib jam bulat di `Asia/Jakarta` (`upper > lower`).
      - `no_overlapping_bookings`: `EXCLUDE USING gist (field_id WITH =, time_range WITH &&) WHERE (status NOT IN ('EXPIRED', 'CANCELLED'))`.
    - Status: `PENDING_PAYMENT`, `CONFIRMED`, `CHECKED_IN`, `COMPLETED`, `EXPIRED`, `CANCELLED`, `NO_SHOW` (tanpa status refund).
    - Index: `(user_id, created_at DESC)` dan `(status, expires_at)`.
    - Kolom tambahan: `planned_pay_amount`, `needs_admin_review`, `review_note`, `version`.
11. **`booking_status_history`**: riwayat transisi status lengkap dengan alasan & `changed_by`.
12. **`payments`**: catatan pembayaran (`DP`/`PELUNASAN`, `online`/`cash`, `provider`, `provider_ref` partial unique, `amount > 0`, `status`, `paid_at`, `received_by`, `expires_at`, `payment_url`, `raw_payload`).
13. **`webhook_events`**: idempotency webhook lewat `event_id UNIQUE`.
14. **`audit_logs`**: log audit **append-only** (hak `UPDATE/DELETE/TRUNCATE` dicabut + trigger `trg_audit_logs_immutable` penolak mutasi), terindeks pada `(entity, entity_id, created_at)`.
15. **`promo_codes`**: kerangka tabel kode promo (belum diaktifkan di UI).

---

## 3. Fungsi & Trigger Database

- `current_app_user_id()` & `current_app_user_role()`: membaca setting lokal transaksi untuk evaluasi kebijakan RLS.
- `get_public_slot_occupancies(field_id, from, to)`: mengembalikan rentang slot `HOLD`/`BOOKED` ke halaman publik tanpa membuka PII pelanggan di balik RLS.
- `expire_stale_booking_holds(field_id, range)`: melepaskan booking `PENDING_PAYMENT` yang melewati `expires_at` menjadi `EXPIRED` dan menulis riwayat status (dipanggil tiap 1 menit oleh worker `pg-boss` maupun di awal transaksi pembuatan booking).
- `prevent_audit_log_mutation()`: menolak setiap operasi `UPDATE`/`DELETE` pada `audit_logs`.
