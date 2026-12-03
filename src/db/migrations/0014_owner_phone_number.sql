-- 0014_owner_phone_number.sql
-- Memperbarui nomor HP akun Owner menjadi 085222233444 (+6285222233444)

UPDATE users
SET phone = '+6285222233444'
WHERE id = (
  SELECT id
  FROM users
  WHERE role = 'owner'
  ORDER BY CASE WHEN phone = '+6281100000001' THEN 0 ELSE 1 END, created_at ASC
  LIMIT 1
)
AND NOT EXISTS (
  SELECT 1 FROM users u2 WHERE u2.phone = '+6285222233444'
);
