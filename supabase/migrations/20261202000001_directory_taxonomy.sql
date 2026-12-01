-- Directory taxonomy (spec 2.1). ADDITIVE ONLY.
-- New: enums, nullable columns on public.opportunities, unexposed `directory` schema,
-- website_host trigger, effective_status()/TTL helpers, directory.facility_candidates.
-- Applied as one transaction; the version row is recorded at the end.
BEGIN;

CREATE SCHEMA IF NOT EXISTS directory;
-- Never exposed through PostgREST: only server-side RPCs (SECURITY DEFINER) read it.
REVOKE ALL ON SCHEMA directory FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------- enums
DO $$ BEGIN
  CREATE TYPE public.facility_category AS ENUM
    ('hospital','clinic','community_health_center','free_clinic','hospice','ems','other');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE TYPE public.application_status AS ENUM
    ('accepting','opening_soon','rolling','closed','unknown');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE TYPE public.program_kind AS ENUM
    ('general_volunteer','student_volunteer','teen_volunteer','shadowing','ems_ride_along','other');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
-- Declaration order = trust order (smaller is better). effective_status() relies on it.
DO $$ BEGIN
  CREATE TYPE public.status_confidence AS ENUM
    ('verified_partner','verified_manual','high','medium','low');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE TYPE public.status_source AS ENUM
    ('hospital_partner','manual_review','facility_website');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ---------------------------------------------------------------- columns
ALTER TABLE public.opportunities
  ADD COLUMN IF NOT EXISTS category          public.facility_category,
  ADD COLUMN IF NOT EXISTS tags              text[],
  ADD COLUMN IF NOT EXISTS state_code        char(2),
  ADD COLUMN IF NOT EXISTS city              text,
  ADD COLUMN IF NOT EXISTS website_host      text,
  ADD COLUMN IF NOT EXISTS system_key        text,
  ADD COLUMN IF NOT EXISTS ccn               text,
  ADD COLUMN IF NOT EXISTS hrsa_site_id      text,
  ADD COLUMN IF NOT EXISTS min_age           smallint,
  ADD COLUMN IF NOT EXISTS category_source   text,   -- which rule/source set `category`
  ADD COLUMN IF NOT EXISTS taxonomy_version  text;   -- TAXONOMY_VERSION that wrote the derived columns

DO $$ BEGIN
  ALTER TABLE public.opportunities ADD CONSTRAINT opportunities_state_code_valid CHECK (
    state_code IS NULL OR state_code IN (
      'AL','AK','AZ','AR','CA','CO','CT','DE','DC','FL','GA','HI','ID','IL','IN','IA','KS','KY',
      'LA','ME','MD','MA','MI','MN','MS','MO','MT','NE','NV','NH','NJ','NM','NY','NC','ND','OH',
      'OK','OR','PA','RI','SC','SD','TN','TX','UT','VT','VA','WA','WV','WI','WY','PR','GU','VI')
  ) NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.opportunities ADD CONSTRAINT opportunities_tags_valid CHECK (
    tags IS NULL OR tags <@ ARRAY['va','pediatric','behavioral','rehab_ltc','academic','critical_access','rural']::text[]
  ) NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.opportunities ADD CONSTRAINT opportunities_min_age_valid CHECK (
    min_age IS NULL OR min_age BETWEEN 10 AND 25
  ) NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ---------------------------------------------------------------- website_host
CREATE OR REPLACE FUNCTION directory.normalize_host(url text)
RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE
SET search_path = ''
AS $$
  SELECT NULLIF(
    regexp_replace(
      lower(
        regexp_replace(
          regexp_replace(btrim(coalesce(url, ''), E' \t\r\n‎‏'), '^[a-zA-Z][a-zA-Z0-9+.-]*://', ''),
          '[/?#:].*$', '')),
      '^www[0-9]?\.', ''),
    '')
$$;

CREATE OR REPLACE FUNCTION directory.set_website_host()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  NEW.website_host := directory.normalize_host(NEW.website);
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION directory.set_website_host() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS opportunities_set_website_host ON public.opportunities;
CREATE TRIGGER opportunities_set_website_host
  BEFORE INSERT OR UPDATE OF website ON public.opportunities
  FOR EACH ROW EXECUTE FUNCTION directory.set_website_host();

-- Backfill the NEW column only. updated_at must not move for 9.5k rows, so the
-- updated_at trigger is disabled for this transaction only (re-enabled below).
ALTER TABLE public.opportunities DISABLE TRIGGER update_opportunities_updated_at;
UPDATE public.opportunities
   SET website_host = directory.normalize_host(website)
 WHERE website IS NOT NULL AND website_host IS DISTINCT FROM directory.normalize_host(website);
ALTER TABLE public.opportunities ENABLE TRIGGER update_opportunities_updated_at;

-- ---------------------------------------------------------------- indexes
CREATE INDEX IF NOT EXISTS idx_opportunities_state_code   ON public.opportunities (state_code);
CREATE INDEX IF NOT EXISTS idx_opportunities_category     ON public.opportunities (category);
CREATE INDEX IF NOT EXISTS idx_opportunities_website_host ON public.opportunities (website_host) WHERE website_host IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_opportunities_system_key   ON public.opportunities (system_key)   WHERE system_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_opportunities_ccn          ON public.opportunities (ccn)          WHERE ccn IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_opportunities_hrsa_site_id ON public.opportunities (hrsa_site_id) WHERE hrsa_site_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_opportunities_tags         ON public.opportunities USING gin (tags) WHERE tags IS NOT NULL;

-- ---------------------------------------------------------------- status model
-- TTL (days since checked_at) per raw status. opening_soon is bounded separately.
CREATE OR REPLACE FUNCTION directory.status_ttl_days(s public.application_status)
RETURNS int LANGUAGE sql IMMUTABLE PARALLEL SAFE
SET search_path = ''
AS $$
  SELECT CASE s WHEN 'accepting' THEN 21 WHEN 'rolling' THEN 60 WHEN 'closed' THEN 45
                WHEN 'opening_soon' THEN 120 ELSE NULL END
$$;

-- Single source of truth for what a status means TODAY. Computed at query time so
-- staleness is enforced even if the crawler stops. Returns (status, stale, basis,
-- eff_confidence). eff_confidence is the confidence to display: it is capped at
-- 'medium' when the status came from scheduled_open.
-- Rules in order:
--   1  closes_on < today                      -> closed        (window_ended)
--   2  raw unknown / null                     -> unknown       (no_data)
--   3  partner confidence                     -> raw as-is     (partner; only 1 and 2 apply)
--   4  checked_at null                        -> unknown       (never_checked)
--   5  confidence gating                      -> unknown       (insufficient_confidence)
--        low -> never; medium -> only 'rolling'; accepting/opening_soon/closed need >= high
--   6  opening_soon and opens_on <= today     -> accepting     (scheduled_open) while
--        today <= opens_on + 14 days and checked_at within 120 days, else stale
--   7  TTL since checked_at                   -> unknown       (stale, stale=true)
--        accepting 21d, rolling 60d, closed 45d, opening_soon min(120d, until opens_on)
CREATE OR REPLACE FUNCTION directory.effective_status(
  raw     public.application_status,
  opens_on  date,
  closes_on date,
  checked_at timestamptz,
  conf    public.status_confidence,
  today   date DEFAULT current_date)
RETURNS TABLE(status public.application_status, stale boolean, basis text, eff_confidence public.status_confidence)
LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE
SET search_path = ''
AS $$
DECLARE
  checked_on date := (checked_at AT TIME ZONE 'UTC')::date;
  age_days int;
BEGIN
  IF closes_on IS NOT NULL AND closes_on < today THEN
    RETURN QUERY SELECT 'closed'::public.application_status, false, 'window_ended', conf;
    RETURN;
  END IF;

  IF raw IS NULL OR raw = 'unknown' THEN
    RETURN QUERY SELECT 'unknown'::public.application_status, false, 'no_data', conf;
    RETURN;
  END IF;

  -- Partner positions: valid until their own deadline (rule 1) and status.
  IF conf = 'verified_partner' THEN
    RETURN QUERY SELECT raw, false, 'partner', conf;
    RETURN;
  END IF;

  IF checked_at IS NULL OR conf IS NULL THEN
    RETURN QUERY SELECT 'unknown'::public.application_status, true, 'never_checked', conf;
    RETURN;
  END IF;

  IF conf = 'low' OR (conf = 'medium' AND raw <> 'rolling') THEN
    RETURN QUERY SELECT 'unknown'::public.application_status, false, 'insufficient_confidence', conf;
    RETURN;
  END IF;

  age_days := today - checked_on;

  IF raw = 'opening_soon' AND opens_on IS NOT NULL AND opens_on <= today THEN
    IF today <= opens_on + 14 AND age_days <= 120 THEN
      RETURN QUERY SELECT 'accepting'::public.application_status, false, 'scheduled_open',
                          GREATEST(conf, 'medium'::public.status_confidence);
    ELSE
      RETURN QUERY SELECT 'unknown'::public.application_status, true, 'stale', conf;
    END IF;
    RETURN;
  END IF;

  IF age_days > directory.status_ttl_days(raw) THEN
    RETURN QUERY SELECT 'unknown'::public.application_status, true, 'stale', conf;
    RETURN;
  END IF;

  RETURN QUERY SELECT raw, false, 'checked', conf;
END $$;

-- Functions in the unexposed schema; reachable only by server-side definer RPCs / service role.
REVOKE ALL ON FUNCTION directory.normalize_host(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION directory.status_ttl_days(public.application_status) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION directory.effective_status(public.application_status, date, date, timestamptz, public.status_confidence, date)
  FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------- candidates (review queue for NEW facilities)
CREATE TABLE IF NOT EXISTS directory.facility_candidates (
  id                    bigserial PRIMARY KEY,
  source                text NOT NULL CHECK (source IN ('cms_hospice','hrsa_health_center','va_facility')),
  source_id             text NOT NULL,          -- CCN / HRSA BPHC site id / VA station number
  name                  text NOT NULL,
  address               text,
  city                  text,
  state_code            char(2),
  zip                   text,
  latitude              double precision,
  longitude             double precision,
  coord_basis           text,                   -- 'source' | 'zcta_centroid' | NULL
  phone                 text,
  website               text,
  category              public.facility_category,
  tags                  text[],
  extra                 jsonb NOT NULL DEFAULT '{}'::jsonb,
  nearest_opportunity_id uuid,                  -- closest existing row (diagnostic only)
  nearest_distance_km   real,
  review_status         text NOT NULL DEFAULT 'pending' CHECK (review_status IN ('pending','accepted','rejected')),
  taxonomy_version      text,
  source_vintage        text,
  created_at            timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source, source_id)
);
CREATE INDEX IF NOT EXISTS idx_facility_candidates_state ON directory.facility_candidates (state_code, category);
ALTER TABLE directory.facility_candidates ENABLE ROW LEVEL SECURITY;  -- no policies: service role only
REVOKE ALL ON directory.facility_candidates FROM PUBLIC, anon, authenticated;
REVOKE ALL ON SEQUENCE directory.facility_candidates_id_seq FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------- taxonomy run log
CREATE TABLE IF NOT EXISTS directory.taxonomy_runs (
  id               bigserial PRIMARY KEY,
  taxonomy_version text NOT NULL,
  applied_at       timestamptz NOT NULL DEFAULT now(),
  summary          jsonb NOT NULL DEFAULT '{}'::jsonb
);
ALTER TABLE directory.taxonomy_runs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON directory.taxonomy_runs FROM PUBLIC, anon, authenticated;
REVOKE ALL ON SEQUENCE directory.taxonomy_runs_id_seq FROM PUBLIC, anon, authenticated;

INSERT INTO supabase_migrations.schema_migrations(version, name)
VALUES ('20261202000001', 'directory_taxonomy') ON CONFLICT DO NOTHING;
COMMIT;
