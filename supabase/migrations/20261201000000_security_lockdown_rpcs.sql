-- Security lockdown (2026-12-01).
-- Supabase grants EXECUTE on public functions to PUBLIC by default, so SECURITY DEFINER
-- functions without their own caller check were callable by anyone with the public anon key.

-- CRITICAL: add_admin_by_email had no caller check -> anyone could grant admin to any email.
-- Server-side only from now on (service_role / SQL editor).
REVOKE EXECUTE ON FUNCTION public.add_admin_by_email(text) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.add_admin_by_email(text) TO service_role;

-- Destructive / maintenance: only cron or service_role.
REVOKE EXECUTE ON FUNCTION public.cleanup_unverified_accounts() FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.cleanup_unverified_accounts() TO service_role;
REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated;

-- Event log writes: only triggers (run as owner) and service_role. Stops anonymous spam.
REVOKE EXECUTE ON FUNCTION public.log_platform_event(uuid, text, text, text, uuid, uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.log_platform_event(uuid, text, text, text, uuid, uuid, jsonb) TO service_role;

-- Rate-limit counters: only edge functions (service_role). Stops anyone from exhausting others' limits.
REVOKE EXECUTE ON FUNCTION public.reserve_edge_rate_limit(text, integer, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.reserve_edge_rate_limit(text, integer, integer, integer) TO service_role;
REVOKE EXECUTE ON FUNCTION public.reserve_gmail_send_limits(text, integer, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.reserve_gmail_send_limits(text, integer, integer, integer) TO service_role;

-- Called only by the submit-position-application edge function (service_role).
REVOKE EXECUTE ON FUNCTION public.submit_position_application_atomic(uuid, uuid, text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.submit_position_application_atomic(uuid, uuid, text, text, jsonb) TO service_role;

-- Clinic setup helpers: signed-in clinic staff only, never anonymous.
REVOKE EXECUTE ON FUNCTION public.seed_default_clinic_roles(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.seed_default_onboarding_steps(uuid) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.seed_default_clinic_roles(uuid) TO authenticated, service_role;
GRANT  EXECUTE ON FUNCTION public.seed_default_onboarding_steps(uuid) TO authenticated, service_role;

-- Pin search_path on functions flagged as role-mutable (prevents search_path hijacking).
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure AS sig
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname IN ('is_super_admin','seed_default_clinic_roles','seed_default_onboarding_steps',
        'set_hospital_name_lower','sync_premium_status','update_clinic_members_updated_at',
        'analytics_try_uuid','analytics_path','analytics_url_host','analytics_query_param',
        'analytics_clean_referrer_host','analytics_is_production_host','analytics_is_internal_path',
        'analytics_is_bot_ua','analytics_ua_device','analytics_ua_browser','analytics_ua_os',
        'analytics_ai_assistant','analytics_classify_channel','analytics_is_internal_email')
      AND NOT EXISTS (SELECT 1 FROM unnest(coalesce(p.proconfig, '{}')) c WHERE c LIKE 'search_path=%')
  LOOP
    EXECUTE format('ALTER FUNCTION %s SET search_path = public, pg_temp', r.sig);
  END LOOP;
END $$;
