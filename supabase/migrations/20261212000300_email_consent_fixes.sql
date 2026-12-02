-- Email consent fixes.
--   1. email_unsubscribe() now also switches every per-type flag off, so turning ONE switch back on later
--      cannot bring back kinds the person could not see (the page hides every switch while unsubscribed_all is set).
--   2. One-time repair of rows already left in that state.
--   3. The sign-up "email me about new places" checkbox used to write only profiles.email_opt_in. Give those
--      students the real preference (openings) when they have no email_preferences row.
-- Nothing here sends email. Safe to re-run.

-- ── 1. One unsubscribe stops everything, in every column ──────────────────
CREATE OR REPLACE FUNCTION public.email_unsubscribe(p_token uuid)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid;
BEGIN
  SELECT t.user_id INTO uid FROM public.email_unsubscribe_tokens t WHERE t.token = p_token;
  IF uid IS NULL THEN RETURN false; END IF;
  UPDATE public.profiles SET email_opt_in = false WHERE id = uid;
  INSERT INTO public.email_preferences (user_id, announcements, reminders, weekly_digest, openings, unsubscribed_all)
  VALUES (uid, false, false, false, false, true)
  ON CONFLICT (user_id) DO UPDATE SET
    announcements = false, reminders = false, weekly_digest = false, openings = false, unsubscribed_all = true;
  RETURN true;
END; $$;
REVOKE ALL ON FUNCTION public.email_unsubscribe(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.email_unsubscribe(uuid) TO anon, authenticated;

-- ── 2. Repair rows that are unsubscribed but still have kinds switched on ─
UPDATE public.email_preferences
SET announcements = false, reminders = false, weekly_digest = false, openings = false
WHERE unsubscribed_all IS TRUE
  AND (announcements OR reminders OR weekly_digest OR openings);

-- ── 3. Sign-up checkbox -> real preference ────────────────────────────────
INSERT INTO public.email_preferences (user_id, openings)
SELECT p.id, true
FROM public.profiles p
WHERE p.email_opt_in IS TRUE
  AND NOT EXISTS (SELECT 1 FROM public.email_preferences e WHERE e.user_id = p.id)
ON CONFLICT (user_id) DO NOTHING;
