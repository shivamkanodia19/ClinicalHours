-- Deleting or merging a directory listing must not destroy student data.
--
-- Before this migration experience_entries.opportunity_id and saved_opportunities.opportunity_id were
-- ON DELETE CASCADE, so any DELETE FROM opportunities (remove-duplicates, replace-opportunities,
-- import-csv-hospitals "clear existing", manual SQL) silently erased students' logged hours and saved places.
--
-- 1. experience_entries.opportunity_id -> ON DELETE SET NULL (column is already nullable). A BEFORE DELETE
--    trigger copies the listing name into custom_organization_name first, so the hours row still says where.
-- 2. saved_opportunities.opportunity_id is NOT NULL and part of unique(user_id, opportunity_id), so it cannot
--    be nulled. The same trigger instead turns each saved row into the student's own tracker_items row
--    (name, location, website, status, notes, dates, contact fields) before the cascade removes it.
-- 3. public.merge_opportunity(p_keep, p_remove) repoints every student-owned row to the surviving listing.
--    The edge functions call it for each removed id before deleting.
-- 4. public.admin_opportunity_student_impact(uuid[]) is the cheap read behind the "N students will be
--    affected" admin confirmation.
-- Idempotent: safe to re-run.

-- ---------------------------------------------------------------- indexes
-- saved_opportunities has no index led by opportunity_id (only (user_id, opportunity_id)); the delete trigger,
-- the FK check and the merge all look rows up by opportunity_id.
CREATE INDEX IF NOT EXISTS idx_saved_opportunities_opportunity_id
  ON public.saved_opportunities (opportunity_id);

-- ---------------------------------------------------------------- experience_entries FK
ALTER TABLE public.experience_entries
  DROP CONSTRAINT IF EXISTS experience_entries_opportunity_id_fkey;
ALTER TABLE public.experience_entries
  ADD CONSTRAINT experience_entries_opportunity_id_fkey
  FOREIGN KEY (opportunity_id) REFERENCES public.opportunities(id) ON DELETE SET NULL;

-- ---------------------------------------------------------------- BEFORE DELETE trigger
CREATE OR REPLACE FUNCTION public.preserve_student_data_on_opportunity_delete()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  -- Hours rows keep working after the FK nulls opportunity_id: they carry the organization name.
  UPDATE public.experience_entries
     SET custom_organization_name = OLD.name
   WHERE opportunity_id = OLD.id
     AND coalesce(btrim(custom_organization_name), '') = '';

  -- Saved places become the student's own tracker rows (same status vocabulary in both tables).
  INSERT INTO public.tracker_items
    (user_id, organization_name, role_title, location, website, status,
     applied_on, deadline, follow_up_on, contact_name, contact_email, notes, created_at)
  SELECT s.user_id,
         left(coalesce(nullif(btrim(OLD.name), ''), 'Saved place'), 200),
         left(s.role_title, 200),
         left(OLD.location, 200),
         left(OLD.website, 500),
         s.status,
         s.applied_on,
         s.deadline,
         s.reminder_date::date,
         left(s.contact_name, 200),
         left(s.contact_email, 320),
         left(nullif(concat_ws(E'\n',
                nullif(btrim(s.notes), ''),
                CASE WHEN s.last_contact_date IS NOT NULL THEN 'Last contacted: ' || s.last_contact_date END,
                CASE WHEN s.contacted THEN 'Contacted' END,
                CASE WHEN s.heard_back THEN 'Heard back' END,
                CASE WHEN s.scheduled_interview THEN 'Interview scheduled' END,
                '(Moved from a directory listing that was removed.)'), ''), 5000),
         s.created_at
    FROM public.saved_opportunities s
   WHERE s.opportunity_id = OLD.id;

  RETURN OLD;
END;
$$;

REVOKE ALL ON FUNCTION public.preserve_student_data_on_opportunity_delete() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS preserve_student_data_before_opportunity_delete ON public.opportunities;
CREATE TRIGGER preserve_student_data_before_opportunity_delete
  BEFORE DELETE ON public.opportunities
  FOR EACH ROW EXECUTE FUNCTION public.preserve_student_data_on_opportunity_delete();

-- ---------------------------------------------------------------- merge_opportunity
CREATE OR REPLACE FUNCTION public.merge_opportunity(p_keep uuid, p_remove uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_status_rank constant text[] := ARRAY['Archived','Saved','Researching','Applied','Waiting','Interview','Rejected','Accepted'];
  n_saved_merged int := 0;
  n_saved_moved int := 0;
  n_saved_dup int := 0;
  n_hours int := 0;
  n_rev_moved int := 0;
  n_rev_conflict int := 0;
  n_questions int := 0;
  n_reminders int := 0;
  n_journal int := 0;
  n_apps int := 0;
  n_leads int := 0;
  n_hosp_apps int := 0;
  n_pages int := 0;
BEGIN
  PERFORM public.analytics_assert_admin();   -- admin (has_role) or service_role, same guard as the analytics RPCs

  IF p_keep IS NULL OR p_remove IS NULL OR p_keep = p_remove THEN
    RAISE EXCEPTION 'p_keep and p_remove must be two different listing ids';
  END IF;
  PERFORM 1 FROM public.opportunities WHERE id = p_keep FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Listing to keep (%) does not exist', p_keep; END IF;
  PERFORM 1 FROM public.opportunities WHERE id = p_remove FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Listing to remove (%) does not exist', p_remove; END IF;

  -- saved_opportunities: where the student saved both, fold the removed row into the kept one.
  UPDATE public.saved_opportunities k
     SET notes = CASE
                   WHEN nullif(btrim(r.notes), '') IS NULL THEN k.notes
                   WHEN nullif(btrim(k.notes), '') IS NULL THEN r.notes
                   WHEN position(btrim(r.notes) IN k.notes) > 0 THEN k.notes
                   ELSE k.notes || E'\n\n' || r.notes
                 END,
         status = CASE WHEN coalesce(array_position(v_status_rank, r.status), 0) > coalesce(array_position(v_status_rank, k.status), 0)
                       THEN r.status ELSE k.status END,
         contacted = coalesce(k.contacted, false) OR coalesce(r.contacted, false),
         applied = coalesce(k.applied, false) OR coalesce(r.applied, false),
         heard_back = coalesce(k.heard_back, false) OR coalesce(r.heard_back, false),
         scheduled_interview = coalesce(k.scheduled_interview, false) OR coalesce(r.scheduled_interview, false),
         is_active_experience = coalesce(k.is_active_experience, false) OR coalesce(r.is_active_experience, false),
         deadline = coalesce(k.deadline, r.deadline),
         reminder_date = coalesce(k.reminder_date, r.reminder_date),
         applied_on = CASE WHEN k.applied_on IS NULL THEN r.applied_on
                           WHEN r.applied_on IS NULL THEN k.applied_on
                           ELSE least(k.applied_on, r.applied_on) END,
         last_contact_date = CASE WHEN k.last_contact_date IS NULL THEN r.last_contact_date
                                  WHEN r.last_contact_date IS NULL THEN k.last_contact_date
                                  ELSE greatest(k.last_contact_date, r.last_contact_date) END,
         contact_name = coalesce(nullif(k.contact_name, ''), r.contact_name),
         contact_email = coalesce(nullif(k.contact_email, ''), r.contact_email),
         role_title = coalesce(nullif(k.role_title, ''), r.role_title),
         created_at = least(k.created_at, r.created_at),
         updated_at = now()
    FROM public.saved_opportunities r
   WHERE k.opportunity_id = p_keep AND r.opportunity_id = p_remove AND k.user_id = r.user_id;
  GET DIAGNOSTICS n_saved_merged = ROW_COUNT;

  DELETE FROM public.saved_opportunities r
   WHERE r.opportunity_id = p_remove
     AND EXISTS (SELECT 1 FROM public.saved_opportunities k
                  WHERE k.opportunity_id = p_keep AND k.user_id = r.user_id);
  GET DIAGNOSTICS n_saved_dup = ROW_COUNT;

  UPDATE public.saved_opportunities SET opportunity_id = p_keep WHERE opportunity_id = p_remove;
  GET DIAGNOSTICS n_saved_moved = ROW_COUNT;

  -- Hours
  UPDATE public.experience_entries SET opportunity_id = p_keep WHERE opportunity_id = p_remove;
  GET DIAGNOSTICS n_hours = ROW_COUNT;

  -- Reviews: unique(opportunity_id, user_id). On conflict the more recently edited review wins.
  UPDATE public.reviews k
     SET rating = r.rating, overall_experience = r.overall_experience,
         acceptance_difficulty = r.acceptance_difficulty, staff_friendliness = r.staff_friendliness,
         learning_opportunities = r.learning_opportunities, comment = r.comment, updated_at = r.updated_at
    FROM public.reviews r
   WHERE k.opportunity_id = p_keep AND r.opportunity_id = p_remove AND k.user_id = r.user_id
     AND r.updated_at > k.updated_at;
  DELETE FROM public.reviews r
   WHERE r.opportunity_id = p_remove
     AND EXISTS (SELECT 1 FROM public.reviews k WHERE k.opportunity_id = p_keep AND k.user_id = r.user_id);
  GET DIAGNOSTICS n_rev_conflict = ROW_COUNT;
  UPDATE public.reviews SET opportunity_id = p_keep WHERE opportunity_id = p_remove;
  GET DIAGNOSTICS n_rev_moved = ROW_COUNT;

  -- Questions (answers hang off the question, so they follow), reminders, journal links, applications
  UPDATE public.opportunity_questions SET opportunity_id = p_keep WHERE opportunity_id = p_remove;
  GET DIAGNOSTICS n_questions = ROW_COUNT;
  UPDATE public.reminders SET opportunity_id = p_keep WHERE opportunity_id = p_remove;
  GET DIAGNOSTICS n_reminders = ROW_COUNT;
  UPDATE public.journal_entries SET opportunity_id = p_keep WHERE opportunity_id = p_remove;
  GET DIAGNOSTICS n_journal = ROW_COUNT;
  UPDATE public.applications SET opportunity_id = p_keep WHERE opportunity_id = p_remove;
  GET DIAGNOSTICS n_apps = ROW_COUNT;

  -- Clinic-side links (clinic_leads is NO ACTION and would block the delete)
  UPDATE public.clinic_leads SET linked_opportunity_id = p_keep WHERE linked_opportunity_id = p_remove;
  GET DIAGNOSTICS n_leads = ROW_COUNT;
  UPDATE public.hospital_applications SET opportunity_id = p_keep WHERE opportunity_id = p_remove;
  GET DIAGNOSTICS n_hosp_apps = ROW_COUNT;
  -- hospital_pages.hospital_id is unique: move the page only when the kept listing has none.
  UPDATE public.hospital_pages SET hospital_id = p_keep
   WHERE hospital_id = p_remove
     AND NOT EXISTS (SELECT 1 FROM public.hospital_pages WHERE hospital_id = p_keep);
  GET DIAGNOSTICS n_pages = ROW_COUNT;

  RETURN jsonb_build_object(
    'keep_id', p_keep, 'removed_id', p_remove,
    'saved_moved', n_saved_moved, 'saved_merged', n_saved_merged, 'saved_duplicates_dropped', n_saved_dup,
    'hours_moved', n_hours,
    'reviews_moved', n_rev_moved, 'reviews_conflict_dropped', n_rev_conflict,
    'questions_moved', n_questions, 'reminders_moved', n_reminders,
    'journal_moved', n_journal, 'applications_moved', n_apps,
    'clinic_leads_moved', n_leads, 'hospital_applications_moved', n_hosp_apps, 'hospital_pages_moved', n_pages,
    -- what a student sees: places on their list and hour entries now under the kept listing
    'saved_places', n_saved_moved + n_saved_merged,
    'hour_entries', n_hours);
END;
$$;

REVOKE ALL ON FUNCTION public.merge_opportunity(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.merge_opportunity(uuid, uuid) TO service_role;

-- ---------------------------------------------------------------- impact count for the admin UI
CREATE OR REPLACE FUNCTION public.admin_opportunity_student_impact(p_ids uuid[])
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_saved int;
  v_hours int;
  v_students int;
BEGIN
  PERFORM public.analytics_assert_admin();
  SELECT count(*) INTO v_saved FROM public.saved_opportunities WHERE opportunity_id = ANY (p_ids);
  SELECT count(*) INTO v_hours FROM public.experience_entries WHERE opportunity_id = ANY (p_ids);
  SELECT count(DISTINCT u) INTO v_students FROM (
    SELECT user_id u FROM public.saved_opportunities WHERE opportunity_id = ANY (p_ids)
    UNION ALL
    SELECT user_id FROM public.experience_entries WHERE opportunity_id = ANY (p_ids)) x;
  RETURN jsonb_build_object('saved_places', v_saved, 'hour_entries', v_hours, 'students', v_students);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_opportunity_student_impact(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_opportunity_student_impact(uuid[]) TO authenticated, service_role;
