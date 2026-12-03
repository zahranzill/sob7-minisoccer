-- 0015_remove_7v7_arena_format.sql
-- Menghapus teks/label 7v7 pada deskripsi venue dan lapangan karena aturan bermain fleksibel (minimal 8v8)

UPDATE venue_settings
SET description = 'Lapangan mini soccer fleksibel (minimal 8v8) dengan rumput sintetis dan pencahayaan malam.'
WHERE description ILIKE '%7v7%' OR description IS NULL;

UPDATE fields
SET description = 'Lapangan mini soccer rumput sintetis fleksibel (minimal 8v8)'
WHERE description ILIKE '%7v7%' OR description IS NULL;
