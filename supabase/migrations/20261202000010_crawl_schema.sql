-- freshness-pipeline: crawl schema (spec 2.2). ADDITIVE ONLY. One transaction.
-- New unexposed schema `crawl`: per-host politeness state, monitored pages, check history,
-- run log, review queue, page -> facility fan-out. Not reachable via PostgREST
-- (anon/authenticated revoked). A NOLOGIN role `crawler_writer` is created with DML on crawl.*
-- only; the owner sets a password / makes it LOGIN out of band (never service_role in CI).
BEGIN;

CREATE SCHEMA IF NOT EXISTS crawl;
REVOKE ALL ON SCHEMA crawl FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------- hosts
CREATE TABLE IF NOT EXISTS crawl.hosts (
  host                 text PRIMARY KEY,
  robots_txt           text,
  robots_fetched_at    timestamptz,
  crawl_delay_s        smallint,
  disallow_all         boolean NOT NULL DEFAULT false,
  consecutive_failures smallint NOT NULL DEFAULT 0,
  blocked_until        timestamptz,
  block_reason         text CHECK (block_reason IS NULL OR block_reason IN ('403','429','5xx','network','waf','robots','robots_delay'))
);

-- ---------------------------------------------------------------- systems (discovery unit = system_key)
CREATE TABLE IF NOT EXISTS crawl.systems (
  system_key         text PRIMARY KEY,
  home_url           text NOT NULL,
  member_count       int  NOT NULL DEFAULT 1,
  discovery_state    text NOT NULL DEFAULT 'pending' CHECK (discovery_state IN ('pending','found','none','blocked')),
  discovery_attempts smallint NOT NULL DEFAULT 0,
  last_discovery_at  timestamptz,
  next_discovery_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_crawl_systems_pending
  ON crawl.systems (member_count DESC, system_key) WHERE discovery_state = 'pending';

-- ---------------------------------------------------------------- pages
CREATE TABLE IF NOT EXISTS crawl.pages (
  id                 bigserial PRIMARY KEY,
  url                text NOT NULL UNIQUE,
  host               text NOT NULL REFERENCES crawl.hosts(host),
  system_key         text,
  page_kind          public.program_kind,
  discovered_via     text CHECK (discovered_via IN
                       ('seed_application_links','homepage_anchor','path_probe','sitemap','manual')),
  source             public.status_source NOT NULL DEFAULT 'facility_website',
  etag               text,
  last_modified      text,
  content_hash       text,
  final_url          text,
  http_status        smallint,
  tier               smallint CHECK (tier BETWEEN 1 AND 4),
  next_check_at      timestamptz,
  last_fetched_at    timestamptz,
  last_changed_at    timestamptz,
  checked_at         timestamptz,                 -- last time the status was (re)confirmed against the live page
  raw_status         public.application_status NOT NULL DEFAULT 'unknown',
  closed_reason      text CHECK (closed_reason IS NULL OR closed_reason IN ('paused','cycle_ended','not_offered')),
  opens_on           date,
  closes_on          date,
  apply_url          text,
  platform           text,
  min_age            smallint,
  evidence           text CHECK (evidence IS NULL OR length(evidence) <= 200),
  confidence         public.status_confidence,
  classifier_version text,
  manual_lock        boolean NOT NULL DEFAULT false,  -- manual override wins until cleared
  created_at         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_crawl_pages_due     ON crawl.pages (next_check_at) WHERE tier IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_crawl_pages_host    ON crawl.pages (host);
CREATE INDEX IF NOT EXISTS idx_crawl_pages_system  ON crawl.pages (system_key) WHERE system_key IS NOT NULL;

-- ---------------------------------------------------------------- page -> facility fan-out
CREATE TABLE IF NOT EXISTS crawl.page_opportunities (
  page_id        bigint NOT NULL REFERENCES crawl.pages(id) ON DELETE CASCADE,
  opportunity_id uuid   NOT NULL REFERENCES public.opportunities(id) ON DELETE CASCADE,
  scope          text   NOT NULL CHECK (scope IN ('facility','system')),
  PRIMARY KEY (page_id, opportunity_id)
);
CREATE INDEX IF NOT EXISTS idx_crawl_page_opps_opp ON crawl.page_opportunities (opportunity_id);

-- ---------------------------------------------------------------- history (hash change, status change or error only)
CREATE TABLE IF NOT EXISTS crawl.page_checks (
  id          bigserial PRIMARY KEY,
  page_id     bigint NOT NULL REFERENCES crawl.pages(id) ON DELETE CASCADE,
  checked_at  timestamptz NOT NULL DEFAULT now(),
  http_status smallint,
  content_hash text,
  prev_status public.application_status,
  new_status  public.application_status,
  opens_on    date,
  closes_on   date,
  evidence    text CHECK (evidence IS NULL OR length(evidence) <= 200),
  confidence  public.status_confidence,
  error       text,
  duration_ms int
);
CREATE INDEX IF NOT EXISTS idx_crawl_page_checks_page ON crawl.page_checks (page_id, checked_at DESC);

-- ---------------------------------------------------------------- runs
CREATE TABLE IF NOT EXISTS crawl.runs (
  id             bigserial PRIMARY KEY,
  started_at     timestamptz NOT NULL DEFAULT now(),
  finished_at    timestamptz,
  git_sha        text,
  shard          smallint,
  pages_due      int NOT NULL DEFAULT 0,
  fetched        int NOT NULL DEFAULT 0,
  not_modified   int NOT NULL DEFAULT 0,
  unchanged_hash int NOT NULL DEFAULT 0,
  changed        int NOT NULL DEFAULT 0,
  status_changes int NOT NULL DEFAULT 0,
  errors         int NOT NULL DEFAULT 0,
  blocked_hosts  int NOT NULL DEFAULT 0,
  systems_discovered int NOT NULL DEFAULT 0,
  pages_discovered   int NOT NULL DEFAULT 0
);

-- ---------------------------------------------------------------- review queue
CREATE TABLE IF NOT EXISTS crawl.review_queue (
  page_id         bigint PRIMARY KEY REFERENCES crawl.pages(id) ON DELETE CASCADE,
  reason          text NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  resolved_at     timestamptz,
  resolved_status public.application_status,
  resolved_by     uuid
);

-- ---------------------------------------------------------------- read-only views over public data
-- Plain (owner-privileged) views so crawler_writer needs no grant on public tables / RLS.
CREATE OR REPLACE VIEW crawl.opportunity_sites AS
  SELECT o.id, o.name, o.website, o.website_host, o.system_key, o.state_code
    FROM public.opportunities o
   WHERE o.website_host IS NOT NULL AND o.system_key IS NOT NULL;

-- application_links -> opportunities. 'name' = exact (lower) name match => facility scope;
-- 'host' = same website host => system scope.
CREATE OR REPLACE VIEW crawl.seed_links AS
  SELECT al.application_url, o.id AS opportunity_id, o.system_key, 'name'::text AS match_type
    FROM public.application_links al
    JOIN public.opportunities o ON lower(o.name) = al.hospital_name_lower
   WHERE al.application_url ~* '^https?://' AND o.system_key IS NOT NULL
  UNION
  SELECT al.application_url, o.id, o.system_key, 'host'
    FROM public.application_links al
    JOIN public.opportunities o
      ON o.website_host IS NOT NULL
     AND o.website_host = directory.normalize_host(al.hospital_website)
   WHERE al.application_url ~* '^https?://' AND o.system_key IS NOT NULL;

-- Best page per (facility, program kind): facility-scoped beats system-scoped, then trust, then recency.
-- For the public-directory-api module; raw columns only (apply directory.effective_status() on top).
CREATE OR REPLACE VIEW crawl.opportunity_pages AS
  SELECT DISTINCT ON (po.opportunity_id, p.page_kind)
         po.opportunity_id, po.scope, p.id AS page_id, p.page_kind, p.url, p.source,
         p.raw_status, p.closed_reason, p.opens_on, p.closes_on, p.apply_url, p.platform, p.min_age,
         p.evidence, p.confidence, p.checked_at
    FROM crawl.page_opportunities po
    JOIN crawl.pages p ON p.id = po.page_id
   ORDER BY po.opportunity_id, p.page_kind,
            (po.scope = 'facility') DESC,
            p.confidence NULLS LAST,           -- enum order = trust order
            p.checked_at DESC NULLS LAST;

-- ---------------------------------------------------------------- privileges
DO $$ BEGIN
  CREATE ROLE crawler_writer NOLOGIN;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

REVOKE ALL ON ALL TABLES    IN SCHEMA crawl FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA crawl FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA crawl TO crawler_writer, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON
  crawl.hosts, crawl.systems, crawl.pages, crawl.page_opportunities, crawl.page_checks,
  crawl.runs, crawl.review_queue TO crawler_writer, service_role;
GRANT SELECT ON crawl.opportunity_sites, crawl.seed_links, crawl.opportunity_pages TO crawler_writer, service_role;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA crawl TO crawler_writer, service_role;

INSERT INTO supabase_migrations.schema_migrations(version, name)
VALUES ('20261202000010', 'crawl_schema') ON CONFLICT DO NOTHING;
COMMIT;
