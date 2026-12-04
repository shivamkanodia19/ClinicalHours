-- email_audience_page: "column reference user_id is ambiguous" on every real send.
-- The RETURNS TABLE column user_id clashed with ON CONFLICT (user_id). Resolve names to table columns.
CREATE OR REPLACE FUNCTION public.email_audience_page(p_kind text, p_dedupe_key text, p_limit integer DEFAULT 100)
 RETURNS TABLE(user_id uuid, email text, full_name text, last_active timestamp with time zone, city text, state text, token uuid)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
#variable_conflict use_column
DECLARE n int := least(greatest(coalesce(p_limit, 100), 1), 1000);
BEGIN
  INSERT INTO public.email_unsubscribe_tokens (user_id)
  SELECT x.user_id FROM (
    SELECT q.user_id FROM public.email_pending(p_kind, p_dedupe_key) q
    ORDER BY q.last_active DESC NULLS LAST LIMIT n) x
  ON CONFLICT (user_id) DO NOTHING;

  RETURN QUERY
  SELECT q.user_id, q.email, q.full_name, q.last_active, q.city, q.state, t.token
  FROM (SELECT * FROM public.email_pending(p_kind, p_dedupe_key) pp
        ORDER BY pp.last_active DESC NULLS LAST LIMIT n) q
  JOIN public.email_unsubscribe_tokens t ON t.user_id = q.user_id
  ORDER BY q.last_active DESC NULLS LAST;
END; $function$;
