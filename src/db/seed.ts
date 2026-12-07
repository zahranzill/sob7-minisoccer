import { pathToFileURL } from 'node:url';
import { createPool } from './pool';
import { getMigrationConnectionString } from './migrate';
import { hashPassword } from '@/modules/auth/password';

export async function seedDatabase(
  connectionString: string = getMigrationConnectionString(),
): Promise<void> {
  const pool = createPool(connectionString, { max: 1 });

  try {
    const [ownerHash, adminHash, customerHash] = await Promise.all([
      hashPassword('Sob7Owner123'),
      hashPassword('Sob7Admin123'),
      hashPassword('Sob7User123'),
    ]);

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      // 1. Users: 1 owner, 1 admin, 3 pelanggan
      await client.query(
        `
        INSERT INTO users (phone, password_hash, name, address, role, must_change_password, status)
        VALUES
          ('+6285222233444', $1, 'Owner SOB.7', 'Jl. Contoh Venue No. 1, Jakarta', 'owner', false, 'ACTIVE'),
          ('+6281100000002', $2, 'Admin SOB.7', 'Jl. Contoh Venue No. 1, Jakarta', 'admin', false, 'ACTIVE'),
          ('+6281200000001', $3, 'Pelanggan Satu', 'Jakarta Selatan', 'customer', false, 'ACTIVE'),
          ('+6281200000002', $3, 'Pelanggan Dua', 'Jakarta Timur', 'customer', false, 'ACTIVE'),
          ('+6281200000003', $3, 'Pelanggan Tiga', 'Depok', 'customer', false, 'ACTIVE')
        ON CONFLICT (phone) DO NOTHING;
        `,
        [ownerHash, adminHash, customerHash],
      );

      // 2. Venue settings (single row, TODO-RAPAT untuk seluruh parameter kebijakan bisnis)
      await client.query(`
        INSERT INTO venue_settings (
          id,
          name,
          address,
          description,
          lat,
          lng,
          map_url,
          photos,
          facilities,
          whatsapp_number,
          bank_name,
          bank_account_number,
          bank_account_holder,
          timezone,
          dp_mode,
          dp_min_percent,
          dp_min_amount,
          dp_night_min_amount,
          settlement_deadline_hours,
          hold_minutes,
          min_booking_hours,
          max_booking_hours,
          max_advance_days,
          policy_version,
          is_active
        )
        VALUES (
          1,
          'SOB.7 Mini Soccer',
          'Jl. Contoh Mini Soccer No. 7, Jakarta', -- TODO-RAPAT: alamat final venue
          'Lapangan mini soccer fleksibel (minimal 8v8) dengan rumput sintetis dan pencahayaan malam.', -- TODO-RAPAT
          -6.200000,                              -- TODO-RAPAT: koordinat lat final
          106.816666,                             -- TODO-RAPAT: koordinat lng final
          'https://maps.google.com/?q=-6.200000,106.816666', -- TODO-RAPAT: tautan peta
          '[]'::jsonb,
          '["Rumput Sintetis", "Lampu Malam", "Parkir Luas", "Mushola", "Kantin", "Toilet / Kamar Mandi Bersih"]'::jsonb, -- TODO-RAPAT
          '6285284661686',                         -- nomor WhatsApp admin resmi (085284661686)
          'BCA',                                   -- nama bank rekening Owner untuk transfer manual
          '1484817777',                            -- nomor rekening BCA Owner
          'Indra Achdiat',                         -- nama pemilik rekening Owner
          'Asia/Jakarta',
          'FIXED',                                 -- mode DP nominal tetap berbasis sesi jam (tanpa minimal persen)
          30,                                      -- nilai historis kolom dp_min_percent
          150000,                                  -- nominal DP minimum jam 07:00-17:00
          250000,                                  -- nominal DP minimum jam 17:00-23:00
          24,                                      -- batas pelunasan (24 jam sebelum main)
          5,                                       -- hold slot PENDING_PAYMENT (5 menit)
          1,                                       -- durasi minimum booking (1 jam)
          3,                                       -- durasi maksimum booking (3 jam)
          30,                                     -- batas hari booking ke depan (30 hari)
          'v1',
          true
        )
        ON CONFLICT (id) DO NOTHING;
      `);

      // 3. Field (single row)
      await client.query(`
        INSERT INTO fields (id, name, description, is_active)
        VALUES (
          1,
          'Lapangan Utama SOB.7',
          'Lapangan mini soccer rumput sintetis fleksibel (minimal 8v8)', -- TODO-RAPAT: deskripsi final lapangan
          true
        )
        ON CONFLICT (id) DO NOTHING;
      `);

      // 4. Operating hours CONTOH (0 = Minggu .. 6 = Sabtu) — TODO-RAPAT
      await client.query(`
        INSERT INTO operating_hours (day_of_week, open_time, close_time, is_open)
        VALUES
          (0, '07:00:00', '23:00:00', true), -- TODO-RAPAT: jam operasional contoh Minggu
          (1, '07:00:00', '23:00:00', true), -- TODO-RAPAT: jam operasional contoh Senin
          (2, '07:00:00', '23:00:00', true), -- TODO-RAPAT: jam operasional contoh Selasa
          (3, '07:00:00', '23:00:00', true), -- TODO-RAPAT: jam operasional contoh Rabu
          (4, '07:00:00', '23:00:00', true), -- TODO-RAPAT: jam operasional contoh Kamis
          (5, '07:00:00', '23:00:00', true), -- TODO-RAPAT: jam operasional contoh Jumat
          (6, '07:00:00', '23:00:00', true)  -- TODO-RAPAT: jam operasional contoh Sabtu
        ON CONFLICT (day_of_week) DO NOTHING;
      `);

      // 5. Pricing rules CONTOH (IDR integer per jam) — TODO-RAPAT
      const existingRules = await client.query<{ count: string }>(
        'SELECT count(*)::text AS count FROM pricing_rules WHERE field_id = 1',
      );
      if (Number(existingRules.rows[0]?.count ?? '0') === 0) {
        await client.query(`
          INSERT INTO pricing_rules (
            field_id, day_type, label, is_peak, start_time, end_time, price_per_hour, valid_from, valid_to, is_active
          )
          VALUES
            -- Weekday: 325rb / 425rb / 525rb; Weekend & Hari Libur Nasional: 350rb / 450rb / 550rb
            (1, 'WEEKDAY', 'Pagi', false, '07:00:00', '14:00:00', 325000, '2026-01-01', NULL, true),
            (1, 'WEEKDAY', 'Sore', false, '14:00:00', '17:00:00', 425000, '2026-01-01', NULL, true),
            (1, 'WEEKDAY', 'Malam', true, '17:00:00', '23:00:00', 525000, '2026-01-01', NULL, true),
            (1, 'WEEKEND', 'Pagi', false, '07:00:00', '14:00:00', 350000, '2026-01-01', NULL, true),
            (1, 'WEEKEND', 'Sore', false, '14:00:00', '17:00:00', 450000, '2026-01-01', NULL, true),
            (1, 'WEEKEND', 'Malam', true, '17:00:00', '23:00:00', 550000, '2026-01-01', NULL, true),
            (1, 'HOLIDAY', 'Pagi', false, '07:00:00', '14:00:00', 350000, '2026-01-01', NULL, true),
            (1, 'HOLIDAY', 'Sore', false, '14:00:00', '17:00:00', 450000, '2026-01-01', NULL, true),
            (1, 'HOLIDAY', 'Malam', true, '17:00:00', '23:00:00', 550000, '2026-01-01', NULL, true);
        `);
      }

      // 6. Contoh hari libur nasional — TODO-RAPAT
      await client.query(`
        INSERT INTO holidays (holiday_date, name, is_active)
        VALUES ('2027-01-01', 'Tahun Baru 2027 (Contoh)', true) -- TODO-RAPAT
        ON CONFLICT (holiday_date) DO NOTHING;
      `);

      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  } finally {
    await pool.end();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  seedDatabase()
    .then(() => {
      console.log('Seed pengembangan berhasil dijalankan.');
    })
    .catch((err) => {
      console.error('Gagal menjalankan seed:', err);
      process.exit(1);
    });
}
