-- Student revamp: journal, application tracker (custom rows), profile cycle,
-- email unsubscribe tokens, admin email log, admin workspace + benchmark RPCs.
-- Additive only: new tables/columns/functions. No drops, no policy edits.

BEGIN;

-- ── Profiles ────────────────────────────────────────────────────────────────
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS application_cycle smallint
    CHECK (application_cycle IS NULL OR application_cycle BETWEEN 2020 AND 2040),
  ADD COLUMN IF NOT EXISTS journey_stage text
    CHECK (journey_stage IS NULL OR journey_stage IN ('exploring','building','applying','accepted')),
  ADD COLUMN IF NOT EXISTS email_unsubscribe_token uuid NOT NULL DEFAULT gen_random_uuid();

CREATE UNIQUE INDEX IF NOT EXISTS profiles_email_unsubscribe_token_key
  ON public.profiles (email_unsubscribe_token);

-- ── Saved opportunities: spreadsheet columns ────────────────────────────────
ALTER TABLE public.saved_opportunities
  ADD COLUMN IF NOT EXISTS applied_on date,
  ADD COLUMN IF NOT EXISTS contact_name text,
  ADD COLUMN IF NOT EXISTS contact_email text,
  ADD COLUMN IF NOT EXISTS role_title text;

-- ── Tracker items: student's own clinics not in the directory ──────────────
CREATE TABLE IF NOT EXISTS public.tracker_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  organization_name text NOT NULL CHECK (char_length(organization_name) BETWEEN 1 AND 200),
  role_title text CHECK (role_title IS NULL OR char_length(role_title) <= 200),
  location text CHECK (location IS NULL OR char_length(location) <= 200),
  website text CHECK (website IS NULL OR char_length(website) <= 500),
  status text NOT NULL DEFAULT 'Saved'
    CHECK (status IN ('Saved','Researching','Applied','Waiting','Interview','Accepted','Rejected','Archived')),
  applied_on date,
  deadline date,
  follow_up_on date,
  contact_name text CHECK (contact_name IS NULL OR char_length(contact_name) <= 200),
  contact_email text CHECK (contact_email IS NULL OR char_length(contact_email) <= 320),
  hours numeric(7,2) CHECK (hours IS NULL OR (hours >= 0 AND hours <= 100000)),
  notes text CHECK (notes IS NULL OR char_length(notes) <= 5000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS tracker_items_user_idx ON public.tracker_items (user_id, created_at DESC);

ALTER TABLE public.tracker_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY tracker_items_owner_all ON public.tracker_items
  FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY tracker_items_admin_read ON public.tracker_items
  FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

-- ── Journal ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.journal_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  entry_date date NOT NULL DEFAULT current_date,
  title text CHECK (title IS NULL OR char_length(title) <= 200),
  body text NOT NULL DEFAULT '' CHECK (char_length(body) <= 20000),
  opportunity_id uuid REFERENCES public.opportunities(id) ON DELETE SET NULL,
  tracker_item_id uuid REFERENCES public.tracker_items(id) ON DELETE SET NULL,
  experience_label text CHECK (experience_label IS NULL OR char_length(experience_label) <= 200),
  tags text[] NOT NULL DEFAULT '{}',
  hours numeric(6,2) CHECK (hours IS NULL OR (hours >= 0 AND hours <= 24)),
  is_most_meaningful boolean NOT NULL DEFAULT false,
  source text NOT NULL DEFAULT 'web'
    CHECK (source IN ('web','import_paste','import_text','import_docx','import_csv')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS journal_entries_user_idx ON public.journal_entries (user_id, entry_date DESC);

ALTER TABLE public.journal_entries ENABLE ROW LEVEL SECURITY;
CREATE POLICY journal_entries_owner_all ON public.journal_entries
  FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY journal_entries_admin_read ON public.journal_entries
  FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

-- updated_at triggers
CREATE OR REPLACE FUNCTION public.touch_updated_at_v2()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN NEW.updated_at := now(); RETURN NEW; END; $$;

CREATE TRIGGER tracker_items_touch BEFORE UPDATE ON public.tracker_items
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at_v2();
CREATE TRIGGER journal_entries_touch BEFORE UPDATE ON public.journal_entries
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at_v2();

-- ── Admin email log ────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.admin_email_sends (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sent_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  subject text NOT NULL,
  body text NOT NULL,
  audience jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_test boolean NOT NULL DEFAULT false,
  recipient_count integer NOT NULL DEFAULT 0,
  sent_count integer NOT NULL DEFAULT 0,
  failed_count integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'sending' CHECK (status IN ('sending','sent','partial','failed')),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.admin_email_sends ENABLE ROW LEVEL SECURITY;
CREATE POLICY admin_email_sends_admin_read ON public.admin_email_sends
  FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));
-- Writes happen only from the send-mass-email edge function (service role).

-- ── RPC: unsubscribe by token (called by the public unsubscribe page) ──────
CREATE OR REPLACE FUNCTION public.email_unsubscribe(p_token uuid)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int;
BEGIN
  UPDATE public.profiles SET email_opt_in = false WHERE email_unsubscribe_token = p_token;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n > 0;
END; $$;
REVOKE ALL ON FUNCTION public.email_unsubscribe(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.email_unsubscribe(uuid) TO anon, authenticated;

-- ── RPC: class-year hours benchmark for the calling student ────────────────
-- Percentile of the caller's total logged hours among students with the same
-- graduation_year. Returns null fields when the cohort has < 10 students.
CREATE OR REPLACE FUNCTION public.student_hours_benchmark()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_year int;
  v_mine numeric;
  v_size int;
  v_below int;
  v_median numeric;
BEGIN
  IF v_uid IS NULL THEN RETURN NULL; END IF;
  SELECT graduation_year INTO v_year FROM profiles WHERE id = v_uid;
  IF v_year IS NULL THEN
    RETURN jsonb_build_object('graduation_year', null, 'cohort_size', 0);
  END IF;

  WITH cohort AS (
    SELECT p.id, COALESCE((SELECT SUM(e.hours) FROM experience_entries e WHERE e.user_id = p.id), 0) AS hrs
    FROM profiles p
    WHERE p.graduation_year = v_year
      AND NOT EXISTS (SELECT 1 FROM user_roles r WHERE r.user_id = p.id AND r.role IN ('admin'::app_role, 'moderator'::app_role))
  )
  SELECT COUNT(*),
         COUNT(*) FILTER (WHERE hrs < (SELECT hrs FROM cohort WHERE id = v_uid)),
         percentile_cont(0.5) WITHIN GROUP (ORDER BY hrs),
         (SELECT hrs FROM cohort WHERE id = v_uid)
    INTO v_size, v_below, v_median, v_mine
  FROM cohort;

  IF v_size < 10 THEN
    RETURN jsonb_build_object('graduation_year', v_year, 'cohort_size', v_size);
  END IF;

  RETURN jsonb_build_object(
    'graduation_year', v_year,
    'cohort_size', v_size,
    'my_hours', COALESCE(v_mine, 0),
    'median_hours', round(v_median, 1),
    'percentile', round(100.0 * v_below / v_size)
  );
END; $$;
REVOKE ALL ON FUNCTION public.student_hours_benchmark() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.student_hours_benchmark() TO authenticated;

-- ── RPC: everything a student has, for the admin "view as student" page ────
CREATE OR REPLACE FUNCTION public.admin_get_student_workspace(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, auth AS $$
BEGIN
  PERFORM public.analytics_assert_admin();
  RETURN jsonb_build_object(
    'profile', (
      SELECT to_jsonb(p) - 'stripe_customer_id' - 'stripe_subscription_id' - 'email_unsubscribe_token'
             || jsonb_build_object('email', u.email, 'last_sign_in_at', u.last_sign_in_at,
                                   'auth_provider', u.raw_app_meta_data->>'provider')
      FROM profiles p JOIN auth.users u ON u.id = p.id WHERE p.id = p_user_id),
    'saved', COALESCE((
      SELECT jsonb_agg(to_jsonb(s) || jsonb_build_object(
               'opportunity', jsonb_build_object('id', o.id, 'name', o.name, 'slug', o.slug,
                                                 'type', o.type, 'location', o.location))
             ORDER BY s.created_at DESC)
      FROM saved_opportunities s LEFT JOIN opportunities o ON o.id = s.opportunity_id
      WHERE s.user_id = p_user_id), '[]'::jsonb),
    'tracker_items', COALESCE((
      SELECT jsonb_agg(to_jsonb(t) ORDER BY t.created_at DESC)
      FROM tracker_items t WHERE t.user_id = p_user_id), '[]'::jsonb),
    'journal_entries', COALESCE((
      SELECT jsonb_agg(to_jsonb(j) || jsonb_build_object('opportunity_name', o.name)
             ORDER BY j.entry_date DESC, j.created_at DESC)
      FROM journal_entries j LEFT JOIN opportunities o ON o.id = j.opportunity_id
      WHERE j.user_id = p_user_id), '[]'::jsonb),
    'experience_entries', COALESCE((
      SELECT jsonb_agg(to_jsonb(e) || jsonb_build_object('opportunity_name', o.name)
             ORDER BY e.entry_date DESC)
      FROM experience_entries e LEFT JOIN opportunities o ON o.id = e.opportunity_id
      WHERE e.user_id = p_user_id), '[]'::jsonb)
  );
END; $$;
REVOKE ALL ON FUNCTION public.admin_get_student_workspace(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_get_student_workspace(uuid) TO authenticated;

COMMIT;

-- Tighten default Supabase grants on the new tables (applied as student_revamp_grants).
REVOKE ALL ON public.tracker_items, public.journal_entries, public.admin_email_sends FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.admin_email_sends FROM authenticated;
REVOKE TRUNCATE, REFERENCES, TRIGGER ON public.tracker_items, public.journal_entries FROM authenticated;
