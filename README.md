# SOB.7 Mini Soccer

Aplikasi web sistem pemesanan lapangan **SOB.7 Mini Soccer** berbasis Next.js 16 (App Router), TypeScript strict, Tailwind CSS v4, shadcn/ui, dan PostgreSQL 16.

---

## Prasyarat

- **Node.js** >= 20 dan **npm**
- **Docker** & **Docker Compose** (untuk menjalankan PostgreSQL lokal dan backup/restore `pg_dump`/`pg_restore`)

---

## Menjalankan Secara Lokal dari Nol

### 1. Install Dependencies

```bash
npm install
```

### 2. Jalankan PostgreSQL Lokal (Docker Compose)

```bash
docker compose up -d
docker compose ps
```

Konfigurasi default PostgreSQL lokal (sesuai `docker-compose.yml` & `.env.example`):

- Host / Port: `localhost:5432`
- Database: `sob7_mini_soccer`
- Superuser migrasi (`DATABASE_MIGRATION_URL`): `sob7` / `sob7secret`
- Role runtime aplikasi (`DATABASE_URL`): `app_rw` / `sob7_app_rw_dev_password`
- Role pelaporan read-only (`DATABASE_READONLY_URL`): `readonly_report` / `sob7_readonly_dev_password`

### 3. Konfigurasi Environment Variables

Salin `.env.example` menjadi `.env`:

```powershell
Copy-Item .env.example .env
```

Daftar lengkap variabel lingkungan (divalidasi dengan Zod di `src/lib/env.ts`):

| Variabel                      | Wajib     | Deskripsi                                                                                          | Default Lokal                                  |
| ----------------------------- | --------- | -------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| `DATABASE_URL`                | Ya        | Koneksi PostgreSQL runtime (role least-privilege `app_rw`)                                         | -                                              |
| `DATABASE_MIGRATION_URL`      | Opsional  | Koneksi PostgreSQL untuk menjalankan migrasi/seed                                                  | Fallback ke `DATABASE_URL`                     |
| `DATABASE_READONLY_URL`       | Opsional  | Koneksi read-only (`readonly_report`) untuk `/admin/laporan`                                       | Fallback ke `DATABASE_URL` (`BEGIN READ ONLY`) |
| `SESSION_SECRET`              | Ya (Prod) | Kunci penandatangan/pengamanan sesi (min 32 karakter)                                              | Secret dev default                             |
| `MIDTRANS_SERVER_KEY`         | Opsional  | Server key Midtrans **SANDBOX** (`SB-Mid-server-...`); tanpa kunci ini, dev memakai `MockProvider` | Kosong                                         |
| `MIDTRANS_CLIENT_KEY`         | Opsional  | Client key Midtrans **SANDBOX** (`SB-Mid-client-...`)                                              | Kosong                                         |
| `MOCK_PAYMENT_WEBHOOK_SECRET` | Opsional  | Rahasia HMAC-SHA256 webhook `MockProvider` lokal (dev/test saja)                                   | `sob7-mock-webhook-secret-dev-only`            |
| `NEXT_PUBLIC_APP_URL`         | Opsional  | URL dasar aplikasi                                                                                 | `http://localhost:3000`                        |
| `NODE_ENV`                    | Opsional  | `development` \| `production` \| `test`                                                            | `development`                                  |

> Semua berkas `.env*` diabaikan oleh `.gitignore`. Jangan pernah menyimpan kunci produksi di repositori.

### Catatan Deployment di Vercel (Uji Coba / Production)

Jika men-deploy proyek ke **Vercel**, pastikan langkah berikut terpenuhi agar autentikasi (`/masuk`, `/daftar`) dan koneksi database berjalan normal:

1. Hubungkan instance PostgreSQL cloud (misalnya Neon, Supabase, atau Vercel Postgres) dan atur Environment Variables berikut di **Vercel Project Settings → Environment Variables**:
   - `DATABASE_URL`: URL koneksi PostgreSQL cloud (`createPool` otomatis menyesuaikan TLS/SSL untuk host remote dan pool serverless).
   - `SESSION_SECRET`: string acak **minimal 32 karakter** yang berbeda dari default dev (wajib di lingkungan production/Vercel).
2. Jalankan migrasi & seed ke database cloud sebelum uji coba login:
   ```bash
   npm run db:migrate
   npm run db:seed
   ```

### 4. Migrasi & Seed Database

```bash
npm run db:migrate
npm run db:seed
```

Untuk mengulang migrasi dari database kosong:

```bash
npm run db:reset && npm run db:seed
```

### 5. Jalankan Aplikasi & Worker Latar Belakang

```bash
# Terminal 1: Web Next.js
npm run dev

# Terminal 2: Worker pg-boss (kedaluwarsa hold 1 menit & rekonsiliasi harian 02:00 WIB)
npm run worker:start

# Menjalankan rekonsiliasi pembayaran manual sekali jalan
npm run worker:reconcile
```

Buka [http://localhost:3000](http://localhost:3000) di browser Anda.

---

## Pengujian, Uji Beban & Pemeriksaan Kualitas

| Perintah                                  | Keterangan                                                                                 |
| ----------------------------------------- | ------------------------------------------------------------------------------------------ |
| `npm run format` / `npm run format:check` | Format / cek format kode dengan Prettier                                                   |
| `npm run lint`                            | ESLint strict (`--max-warnings=0`)                                                         |
| `npm run typecheck`                       | `next typegen && tsc --noEmit`                                                             |
| `npm run test`                            | Seluruh unit test Vitest (`tests/unit/*`)                                                  |
| `npm run test:db`                         | Tes integrasi PostgreSQL nyata (`tests/integration/*`, butuh PostgreSQL lokal)             |
| `npm run test:e2e`                        | End-to-End Playwright (`tests/e2e/*`: alur pesan web, admin walk-in, check-in + pelunasan) |
| `npm run test:load`                       | Uji beban konkurensi lokal (`scripts/load-test-slots.mjs`) terhadap slot yang sama         |
| `npm run build`                           | Build produksi Next.js                                                                     |

Contoh menjalankan uji beban konkurensi lokal (150 permintaan paralel memperebutkan 1 slot):

```bash
node scripts/load-test-slots.mjs --mode=http --requests=150 --date=2026-12-15 --hour=19
```

---

## Dokumentasi Teknis & Operasional Lokal

- **Panduan Skema Database**: [`docs/DATABASE_SCHEMA.md`](docs/DATABASE_SCHEMA.md)
- **Runbook Backup & Restore Lokal (`pg_dump` / `pg_restore`)**: [`docs/BACKUP_RESTORE_RUNBOOK.md`](docs/BACKUP_RESTORE_RUNBOOK.md)
- **Daftar Fitur/Keputusan yang Ditunda**: [`docs/DEFERRED_ITEMS.md`](docs/DEFERRED_ITEMS.md)

---

## Ringkasan Keamanan (Hardening OWASP Top 10)

- **Header Keamanan HTTP** (`next.config.ts` & `src/lib/security-headers.ts`): `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, `Strict-Transport-Security` (production), dan `poweredByHeader: false`.
- **Autentikasi & Otorisasi**: Argon2id, cookie sesi `HttpOnly`/`SameSite=Lax`, proxy + guard server (`requireAuth`, `requireRole`, `requireOwnership`, `<OwnerGuard>`), pemaksaan ganti password bila `must_change_password = true`, serta PostgreSQL RLS (`app_rw`, `readonly_report`).
- **Proteksi CSRF, Rate Limit & Audit Log**: verifikasi `Origin`/`Referer`/`Sec-Fetch-Site` (`verifySameOriginRequest`) pada route mutasi berbasis cookie, pembatasan laju login/registrasi/booking, HMAC/SHA-512 verification untuk webhook, sanitasi payload & redaksi Pino logger (`src/lib/logger.ts`), serta tabel `audit_logs` append-only.
- **Audit Dependensi**: `npm audit --json` diperiksa dengan hasil **0 kerentanan**.

---

## Struktur Proyek

```text
src/
├── app/
│   ├── (public)/      # Halaman publik (/, /jadwal, /booking/*, /kebijakan)
│   ├── (auth)/        # Autentikasi (/masuk, /daftar)
│   ├── (customer)/    # Akun pelanggan (/akun/booking, /akun/profil)
│   ├── (admin)/       # Back-office & halaman owner (/admin/*)
│   └── api/           # Route handlers API (auth, bookings, payments, webhooks, admin)
├── components/        # Komponen UI publik, booking, layout responsif, dan admin
├── db/
│   ├── migrations/    # Migrasi SQL bernomor (0001..0008)
│   ├── context.ts     # Helper transaksi SET LOCAL & BEGIN READ ONLY
│   ├── pool.ts        # Koneksi app_rw & readonly_report
│   └── seed.ts        # Seed pengembangan idempotent (TODO-RAPAT)
├── lib/               # Keamanan, rate limit, logger (redact), audit, env, formatter
└── modules/           # Domain modules (auth, venue, booking, payment, admin, report)
scripts/
├── load-test-slots.mjs        # Uji beban konkurensi slot lokal
└── backup-restore-local.ps1   # Skrip pg_dump & pg_restore lokal
docs/
├── DATABASE_SCHEMA.md
├── BACKUP_RESTORE_RUNBOOK.md
└── DEFERRED_ITEMS.md
```
