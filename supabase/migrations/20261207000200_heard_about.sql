-- "How did you hear about ClinicalHours?" (free text, optional).
-- Captured at signup through auth metadata (works before email confirmation, when the client has no session)
-- or later from the first-run dialog. Admins read responses with public.admin_heard_about().

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS heard_about text,
  ADD COLUMN IF NOT EXISTS heard_about_at timestamptz;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'profiles_heard_about_len') THEN
    ALTER TABLE public.profiles ADD CONSTRAINT profiles_heard_about_len CHECK (char_length(heard_about) <= 500);
  END IF;
END $$;

-- Copy the signup answer into the profile when the auth user is created.
CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_heard text := nullif(left(btrim(NEW.raw_user_meta_data->>'heard_about'), 500), '');
BEGIN
  INSERT INTO public.profiles (id, full_name, heard_about, heard_about_at)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'full_name', 'Anonymous User'),
    v_heard,
    CASE WHEN v_heard IS NULL THEN NULL ELSE now() END
  );
  RETURN NEW;
END;
$function$;

-- Admin-only read of responses, newest first.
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
     ORDER BY p.heard_about_at DESC NULLS LAST
     LIMIT least(greatest(p_limit, 1), 2000);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_heard_about(int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_heard_about(int) TO authenticated;
