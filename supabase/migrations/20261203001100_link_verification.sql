-- Website link verification (additive). Reuses link_status / last_verified_at / verification_source.
-- Widens the link_status check to the verifier's vocabulary (keeps the legacy 'active'), and adds
-- diagnostic columns. The website field itself is never touched by the verifier.
BEGIN;

ALTER TABLE public.opportunities
  ADD COLUMN IF NOT EXISTS link_http_status      smallint,
  ADD COLUMN IF NOT EXISTS link_final_url        text,
  ADD COLUMN IF NOT EXISTS link_final_host       text,
  ADD COLUMN IF NOT EXISTS link_cross_domain     boolean,
  ADD COLUMN IF NOT EXISTS link_parked_reason    text,
  ADD COLUMN IF NOT EXISTS link_error            text,
  ADD COLUMN IF NOT EXISTS link_attempts         smallint NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS suggested_website     text;

ALTER TABLE public.opportunities DROP CONSTRAINT IF EXISTS opportunities_link_status_check;
ALTER TABLE public.opportunities
  ADD CONSTRAINT opportunities_link_status_check
  CHECK (link_status IN ('unknown','active','ok','redirected','broken','parked','blocked','timeout'));

ALTER TABLE public.opportunities
  ADD CONSTRAINT opportunities_link_final_url_len CHECK (link_final_url IS NULL OR length(link_final_url) <= 1000) NOT VALID,
  ADD CONSTRAINT opportunities_suggested_website_len CHECK (suggested_website IS NULL OR length(suggested_website) <= 1000) NOT VALID;

COMMENT ON COLUMN public.opportunities.link_status IS 'Homepage check result: unknown|ok|redirected|broken|parked|blocked|timeout (legacy: active). Set by scripts/directory/verify-links.ts.';
COMMENT ON COLUMN public.opportunities.suggested_website IS 'Final URL after a permanent (301/308) redirect to a different host. Suggestion only; website is never rewritten automatically.';
COMMENT ON COLUMN public.opportunities.link_cross_domain IS 'True when the homepage redirect landed on a different registrable domain (possible rebrand or acquisition).';

INSERT INTO supabase_migrations.schema_migrations(version, name) VALUES ('20261203001100', 'link_verification') ON CONFLICT DO NOTHING;
COMMIT;
