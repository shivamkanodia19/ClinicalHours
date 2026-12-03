-- Student feedback ("What would you like to see?") + structured "How did you hear about us?" reads.
-- Owner-only data: students can read their own rows, nobody can read anyone else's except admins through the RPCs below.
-- Writes go through RPCs only (rate limited, validated); no client INSERT/UPDATE/DELETE policy exists.
-- Additive: no existing column or function signature changes. heard_about keeps its meaning; the app now writes
-- "<category key>" or "<category key>: <detail>" (e.g. "ai_assistant: ChatGPT"); older free text is read as "other".

CREATE TABLE IF NOT EXISTS public.student_feedback (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- NULL only for anonymous 'search_miss' rows, which carry no identity at all.
  user_id    uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  body       text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 1000),
  page       text CHECK (char_length(page) <= 200),
  kind       text NOT NULL DEFAULT 'wish' CHECK (kind IN ('wish', 'milestone', 'search_miss')),
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at    timestamptz
);

CREATE INDEX IF NOT EXISTS student_feedback_user_idx    ON public.student_feedback (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS student_feedback_created_idx ON public.student_feedback (created_at DESC);

ALTER TABLE public.student_feedback ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Students read their own feedback" ON public.student_feedback;
CREATE POLICY "Students read their own feedback" ON public.student_feedback
  FOR SELECT TO authenticated USING (user_id = auth.uid());

REVOKE ALL ON public.student_feedback FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.student_feedback TO authenticated;

-- Signed-in submit. Trims, rejects empty/too long, max 5 per user per rolling day.
CREATE OR REPLACE FUNCTION public.submit_feedback(p_body text, p_page text DEFAULT NULL, p_kind text DEFAULT 'wish')
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid  uuid := auth.uid();
  v_body text := btrim(regexp_replace(coalesce(p_body, ''), '[\x01-\x08\x0B\x0C\x0E-\x1F]', '', 'g'), E' \t\r\n');
  v_page text := nullif(left(btrim(coalesce(p_page, '')), 200), '');
  v_id   uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'sign in required' USING ERRCODE = '42501';
  END IF;
  IF p_kind IS NULL OR p_kind NOT IN ('wish', 'milestone') THEN
    RAISE EXCEPTION 'invalid kind' USING ERRCODE = '22023';
  END IF;
  IF char_length(v_body) = 0 THEN
    RAISE EXCEPTION 'empty' USING ERRCODE = '22023';
  END IF;
  IF char_length(v_body) > 1000 THEN
    RAISE EXCEPTION 'too_long' USING ERRCODE = '22023';
  END IF;

  -- Serialize one user's submits so two tabs cannot both slip under the cap.
  PERFORM pg_advisory_xact_lock(hashtext('student_feedback:' || v_uid::text));
  IF (SELECT count(*) FROM public.student_feedback
       WHERE user_id = v_uid AND created_at > now() - interval '1 day') >= 5 THEN
    RAISE EXCEPTION 'rate_limited' USING ERRCODE = '54000';
  END IF;

  INSERT INTO public.student_feedback (user_id, body, page, kind)
  VALUES (v_uid, v_body, v_page, p_kind)
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.submit_feedback(text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_feedback(text, text, text) TO authenticated;

-- Zero-result search note. Callable signed out; stores NO identity (user_id stays NULL, no IP, no session id).
-- Abuse control without identity: identical text is stored once per day, and at most 60 rows per hour overall.
-- Never raises for the caller: the page just moves on.
CREATE OR REPLACE FUNCTION public.submit_search_miss(p_body text, p_page text DEFAULT NULL)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_body text := btrim(regexp_replace(coalesce(p_body, ''), '[\x01-\x08\x0B\x0C\x0E-\x1F]', '', 'g'), E' \t\r\n');
  v_page text := nullif(left(btrim(coalesce(p_page, '')), 200), '');
BEGIN
  IF char_length(v_body) = 0 OR char_length(v_body) > 600 THEN
    RETURN false;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('student_feedback:search_miss'));
  IF EXISTS (SELECT 1 FROM public.student_feedback
              WHERE kind = 'search_miss' AND body = v_body AND created_at > now() - interval '1 day') THEN
    RETURN true;
  END IF;
  IF (SELECT count(*) FROM public.student_feedback
       WHERE kind = 'search_miss' AND created_at > now() - interval '1 hour') >= 60 THEN
    RETURN false;
  END IF;
  INSERT INTO public.student_feedback (user_id, body, page, kind) VALUES (NULL, v_body, v_page, 'search_miss');
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.submit_search_miss(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_search_miss(text, text) TO anon, authenticated;

-- Admin: newest first. Internal/test accounts are included but flagged so the UI can dim them.
CREATE OR REPLACE FUNCTION public.admin_list_feedback(
  p_kind        text DEFAULT NULL,
  p_unread_only boolean DEFAULT false,
  p_user_id     uuid DEFAULT NULL,
  p_limit       int DEFAULT 500
)
RETURNS TABLE (
  id uuid, created_at timestamptz, user_id uuid, student_name text, student_email text,
  is_internal boolean, page text, kind text, body text, read_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
  PERFORM public.analytics_assert_admin();
  RETURN QUERY
    SELECT f.id, f.created_at, f.user_id, p.full_name, u.email::text,
           CASE WHEN f.user_id IS NULL THEN false ELSE public.is_internal_user(f.user_id) END,
           f.page, f.kind, f.body, f.read_at
      FROM public.student_feedback f
      LEFT JOIN public.profiles p ON p.id = f.user_id
      LEFT JOIN auth.users u ON u.id = f.user_id
     WHERE (p_kind IS NULL OR f.kind = p_kind)
       AND (NOT coalesce(p_unread_only, false) OR f.read_at IS NULL)
       AND (p_user_id IS NULL OR f.user_id = p_user_id)
     ORDER BY f.created_at DESC
     LIMIT least(greatest(coalesce(p_limit, 500), 1), 2000);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_mark_feedback_read(p_ids uuid[], p_read boolean DEFAULT true)
RETURNS int
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_n int;
BEGIN
  PERFORM public.analytics_assert_admin();
  UPDATE public.student_feedback
     SET read_at = CASE WHEN coalesce(p_read, true) THEN coalesce(read_at, now()) ELSE NULL END
   WHERE id = ANY (p_ids);
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_feedback(text, boolean, uuid, int) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_mark_feedback_read(uuid[], boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_feedback(text, boolean, uuid, int) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_mark_feedback_read(uuid[], boolean) TO authenticated;

-- "How students heard about us": same signature and columns, now without internal/test accounts.
CREATE OR REPLACE FUNCTION public.admin_heard_about(p_limit int DEFAULT 500)
RETURNS TABLE (answered_at timestamptz, joined_at timestamptz, heard_about text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
    SELECT p.heard_about_at, p.created_at, p.heard_about
      FROM public.profiles p
     WHERE p.heard_about IS NOT NULL
       AND NOT public.is_internal_user(p.id)
     ORDER BY p.heard_about_at DESC NULLS LAST
     LIMIT least(greatest(p_limit, 1), 2000);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_heard_about(int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_heard_about(int) TO authenticated;
