-- 0017_cloud_rls_and_role_compat.sql
-- Kompatibilitas role & RLS pada managed cloud PostgreSQL (mis. Neon / Supabase)
-- bila aplikasi terhubung menggunakan role owner database selain app_rw.

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_rw')
     AND current_user NOT IN ('app_rw', 'readonly_report', 'postgres')
  THEN
    BEGIN
      EXECUTE format('GRANT app_rw TO %I', current_user);
    EXCEPTION
      WHEN OTHERS THEN
        NULL;
    END;
  END IF;
END
$$;
