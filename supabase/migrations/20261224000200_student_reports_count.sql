-- Student reports count: the "Are they taking volunteers right now?" answer now (1) asks the crawler to re-read that place's page and
-- (2) shows on the listing as an anonymous count. Owner-approved 2026-12-03; replaces the old "never shown to anyone" rule for this one question.
-- Idempotent. listing_reports itself is unchanged (still owner-only RLS; admins read it through admin_listing_reports).
--
--  1. listing_reports_queue_recheck(): AFTER INSERT / UPDATE OF answer on listing_reports. A yes or no to taking_volunteers files a row in
--     status_check_requests, the same queue as "Ask us to check" (read by crawl_priority_requests(); the crawler fetches that place's pages
--     first and re-reads them after one day; the row is closed when a covered page is read). Rules, all silent (the student's answer is
--     always saved):
--       - the place has a website or a stored page (listing_has_site), otherwise nothing could be read;
--       - at most one open request per student and place in 7 days;
--       - at most 20 requests per student per day (all sources), below the 30 the "Ask us to check" button allows;
--       - "not sure", a changed "how did you apply", or a repeated identical answer queue nothing.
--  2. listing_student_reports(listing id): counts of yes and no answers from the last 120 days plus the month of the latest of each.
--     SECURITY DEFINER, anon and authenticated. No names, ids, notes or exact dates. A suppressed listing returns zeros, and answers from
--     internal and test accounts (analytics_is_internal_email) are not counted.
BEGIN;

-- ── 1 ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.listing_reports_queue_recheck()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW.question <> 'taking_volunteers' OR NEW.answer NOT IN ('yes', 'no') THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND OLD.answer IS NOT DISTINCT FROM NEW.answer THEN RETURN NEW; END IF;
  BEGIN
    IF public.listing_has_site(NEW.opportunity_id)
       AND NOT EXISTS (SELECT 1 FROM public.status_check_requests r
                        WHERE r.user_id = NEW.user_id AND r.opportunity_id = NEW.opportunity_id
                          AND r.handled_at IS NULL AND r.created_at > now() - interval '7 days')
       AND (SELECT count(*) FROM public.status_check_requests r
             WHERE r.user_id = NEW.user_id AND r.created_at > now() - interval '1 day') < 20 THEN
      UPDATE public.status_check_requests r SET handled_at = now()
       WHERE r.user_id = NEW.user_id AND r.opportunity_id = NEW.opportunity_id AND r.handled_at IS NULL;
      INSERT INTO public.status_check_requests (opportunity_id, user_id) VALUES (NEW.opportunity_id, NEW.user_id);
    END IF;
  EXCEPTION WHEN OTHERS THEN
    NULL;   -- never fail a student's answer because the queue was unavailable
  END;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.listing_reports_queue_recheck() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS listing_reports_queue_recheck ON public.listing_reports;
CREATE TRIGGER listing_reports_queue_recheck AFTER INSERT OR UPDATE OF answer ON public.listing_reports
  FOR EACH ROW EXECUTE FUNCTION public.listing_reports_queue_recheck();

-- ── 2 ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.listing_student_reports(p_opportunity_id uuid)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object(
           'yes', count(*) FILTER (WHERE r.answer = 'yes'),
           'no',  count(*) FILTER (WHERE r.answer = 'no'),
           'yes_latest', to_char(max(r.updated_at) FILTER (WHERE r.answer = 'yes') AT TIME ZONE 'UTC', 'YYYY-MM'),
           'no_latest',  to_char(max(r.updated_at) FILTER (WHERE r.answer = 'no') AT TIME ZONE 'UTC', 'YYYY-MM'))
    FROM public.listing_reports r
   WHERE p_opportunity_id IS NOT NULL
     AND r.opportunity_id = p_opportunity_id
     AND r.question = 'taking_volunteers'
     AND r.answer IN ('yes', 'no')
     AND r.updated_at > now() - interval '120 days'
     AND NOT EXISTS (SELECT 1 FROM directory.suppressions s WHERE s.opportunity_id = p_opportunity_id)
     AND NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = r.user_id AND public.analytics_is_internal_email(u.email::text))
$$;
REVOKE ALL ON FUNCTION public.listing_student_reports(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.listing_student_reports(uuid) TO anon, authenticated, service_role;

INSERT INTO supabase_migrations.schema_migrations(version, name)
VALUES ('20261224000200', 'student_reports_count') ON CONFLICT DO NOTHING;
COMMIT;
