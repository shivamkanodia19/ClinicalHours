-- Table-driven test for directory.effective_status() with a frozen "today" (2026-06-15).
-- Read-only. Run:  supabase db query --linked --project-ref txtzthvqbmcfciujrbpk -f scripts/directory/effective_status.test.sql
-- Result: one row {total, failed, failures[]}; failed must be 0.
WITH cases(name, raw, opens_on, closes_on, checked_at, conf, e_status, e_stale, e_basis) AS (
  VALUES
  -- rule 1: window ended wins over everything (incl. partner)
  ('window ended',                 'accepting', NULL, DATE '2026-06-14', TIMESTAMPTZ '2026-06-14', 'high',             'closed',    false, 'window_ended'),
  ('closes today still open',      'accepting', NULL, DATE '2026-06-15', TIMESTAMPTZ '2026-06-14', 'high',             'accepting', false, 'checked'),
  ('window ended beats partner',   'accepting', NULL, DATE '2026-01-01', TIMESTAMPTZ '2026-06-14', 'verified_partner', 'closed',    false, 'window_ended'),
  ('window ended on rolling',      'rolling',   NULL, DATE '2026-06-01', TIMESTAMPTZ '2026-06-10', 'high',             'closed',    false, 'window_ended'),
  -- rule 2: no data
  ('raw unknown',                  'unknown',   NULL, NULL, TIMESTAMPTZ '2026-06-14', 'high',                           'unknown',   false, 'no_data'),
  ('raw null',                     NULL,        NULL, NULL, TIMESTAMPTZ '2026-06-14', 'high',                           'unknown',   false, 'no_data'),
  -- rule 3: partner exception (no TTL, no gating)
  ('partner very old',             'accepting', NULL, NULL, TIMESTAMPTZ '2025-01-01', 'verified_partner',               'accepting', false, 'partner'),
  ('partner null checked_at',      'rolling',   NULL, NULL, NULL,                      'verified_partner',               'rolling',   false, 'partner'),
  ('partner closed old',           'closed',    NULL, NULL, TIMESTAMPTZ '2025-01-01', 'verified_partner',               'closed',    false, 'partner'),
  -- rule 4: never checked
  ('null checked_at',              'accepting', NULL, NULL, NULL,                      'high',                           'unknown',   true,  'never_checked'),
  ('null conf',                    'accepting', NULL, NULL, TIMESTAMPTZ '2026-06-14', NULL,                              'unknown',   true,  'never_checked'),
  -- rule 5: confidence gating
  ('accepting low',                'accepting', NULL, NULL, TIMESTAMPTZ '2026-06-14', 'low',                            'unknown',   false, 'insufficient_confidence'),
  ('accepting medium',             'accepting', NULL, NULL, TIMESTAMPTZ '2026-06-14', 'medium',                         'unknown',   false, 'insufficient_confidence'),
  ('closed medium',                'closed',    NULL, NULL, TIMESTAMPTZ '2026-06-14', 'medium',                         'unknown',   false, 'insufficient_confidence'),
  ('opening_soon medium',          'opening_soon', DATE '2026-07-01', NULL, TIMESTAMPTZ '2026-06-14', 'medium',         'unknown',   false, 'insufficient_confidence'),
  ('rolling medium ok',            'rolling',   NULL, NULL, TIMESTAMPTZ '2026-06-14', 'medium',                         'rolling',   false, 'checked'),
  ('rolling low',                  'rolling',   NULL, NULL, TIMESTAMPTZ '2026-06-14', 'low',                            'unknown',   false, 'insufficient_confidence'),
  ('accepting verified_manual',    'accepting', NULL, NULL, TIMESTAMPTZ '2026-06-14', 'verified_manual',                'accepting', false, 'checked'),
  ('closed high',                  'closed',    NULL, NULL, TIMESTAMPTZ '2026-06-14', 'high',                           'closed',    false, 'checked'),
  -- rule 7: TTL boundaries (age in whole UTC days vs today)
  ('accepting age 0',              'accepting', NULL, NULL, TIMESTAMPTZ '2026-06-15', 'high',                           'accepting', false, 'checked'),
  ('accepting age 21',             'accepting', NULL, NULL, TIMESTAMPTZ '2026-05-25', 'high',                           'accepting', false, 'checked'),
  ('accepting age 22',             'accepting', NULL, NULL, TIMESTAMPTZ '2026-05-24', 'high',                           'unknown',   true,  'stale'),
  ('accepting age 21 late utc',    'accepting', NULL, NULL, TIMESTAMPTZ '2026-05-25 23:59:59+00', 'high',               'accepting', false, 'checked'),
  ('accepting age 22 early utc',   'accepting', NULL, NULL, TIMESTAMPTZ '2026-05-24 00:00:00+00', 'high',               'unknown',   true,  'stale'),
  ('accepting verified_manual 22', 'accepting', NULL, NULL, TIMESTAMPTZ '2026-05-24', 'verified_manual',                'unknown',   true,  'stale'),
  ('rolling age 60',               'rolling',   NULL, NULL, TIMESTAMPTZ '2026-04-16', 'high',                           'rolling',   false, 'checked'),
  ('rolling age 61',               'rolling',   NULL, NULL, TIMESTAMPTZ '2026-04-15', 'high',                           'unknown',   true,  'stale'),
  ('rolling medium age 61',        'rolling',   NULL, NULL, TIMESTAMPTZ '2026-04-15', 'medium',                         'unknown',   true,  'stale'),
  ('closed age 45',                'closed',    NULL, NULL, TIMESTAMPTZ '2026-05-01', 'high',                           'closed',    false, 'checked'),
  ('closed age 46',                'closed',    NULL, NULL, TIMESTAMPTZ '2026-04-30', 'high',                           'unknown',   true,  'stale'),
  ('opening_soon age 120',         'opening_soon', DATE '2026-07-01', NULL, TIMESTAMPTZ '2026-02-15', 'high',           'opening_soon', false, 'checked'),
  ('opening_soon age 121',         'opening_soon', DATE '2026-07-01', NULL, TIMESTAMPTZ '2026-02-14', 'high',           'unknown',   true,  'stale'),
  ('opening_soon no date',         'opening_soon', NULL, NULL, TIMESTAMPTZ '2026-06-01', 'high',                        'opening_soon', false, 'checked'),
  ('opening_soon opens tomorrow',  'opening_soon', DATE '2026-06-16', NULL, TIMESTAMPTZ '2026-06-10', 'high',           'opening_soon', false, 'checked'),
  -- rule 6: scheduled open (opens_on <= today)
  ('scheduled open today',         'opening_soon', DATE '2026-06-15', NULL, TIMESTAMPTZ '2026-06-01', 'high',           'accepting', false, 'scheduled_open'),
  ('scheduled open +14 days',      'opening_soon', DATE '2026-06-01', NULL, TIMESTAMPTZ '2026-05-20', 'high',           'accepting', false, 'scheduled_open'),
  ('scheduled open +15 days stale','opening_soon', DATE '2026-05-31', NULL, TIMESTAMPTZ '2026-05-20', 'high',           'unknown',   true,  'stale'),
  ('scheduled open checked 120d',  'opening_soon', DATE '2026-06-10', NULL, TIMESTAMPTZ '2026-02-15', 'high',           'accepting', false, 'scheduled_open'),
  ('scheduled open checked 121d',  'opening_soon', DATE '2026-06-10', NULL, TIMESTAMPTZ '2026-02-14', 'high',           'unknown',   true,  'stale'),
  ('scheduled open + manual',      'opening_soon', DATE '2026-06-14', NULL, TIMESTAMPTZ '2026-06-01', 'verified_manual','accepting', false, 'scheduled_open'),
  ('scheduled open medium gated',  'opening_soon', DATE '2026-06-14', NULL, TIMESTAMPTZ '2026-06-01', 'medium',         'unknown',   false, 'insufficient_confidence'),
  ('scheduled open but window over','opening_soon', DATE '2026-06-01', DATE '2026-06-10', TIMESTAMPTZ '2026-06-01', 'high', 'closed', false, 'window_ended'),
  ('opening_soon in future w/ closes','opening_soon', DATE '2026-07-01', DATE '2026-08-01', TIMESTAMPTZ '2026-06-01', 'high', 'opening_soon', false, 'checked')
),
res AS (
  SELECT c.*, r.status AS a_status, r.stale AS a_stale, r.basis AS a_basis
  FROM cases c
  CROSS JOIN LATERAL directory.effective_status(
    c.raw::public.application_status, c.opens_on, c.closes_on, c.checked_at,
    c.conf::public.status_confidence, DATE '2026-06-15') r
),
extra AS (
  -- scheduled_open caps displayed confidence at medium; verified_manual stays capped, high -> medium
  SELECT 'eff_confidence capped at medium' AS name,
         (SELECT eff_confidence::text FROM directory.effective_status('opening_soon', DATE '2026-06-14', NULL, TIMESTAMPTZ '2026-06-10', 'high', DATE '2026-06-15')) = 'medium' AS ok
  UNION ALL
  SELECT 'eff_confidence unchanged for checked',
         (SELECT eff_confidence::text FROM directory.effective_status('accepting', NULL, NULL, TIMESTAMPTZ '2026-06-10', 'high', DATE '2026-06-15')) = 'high'
  UNION ALL
  SELECT 'default today arg works (current_date)',
         (SELECT status::text FROM directory.effective_status('accepting', NULL, NULL, now(), 'high')) = 'accepting'
  UNION ALL
  SELECT 'normalize_host strips scheme/www/port/path',
         directory.normalize_host(' HTTPS://WWW.Foo.org:8080/a?b ') = 'foo.org'
  UNION ALL
  SELECT 'normalize_host null/empty', directory.normalize_host(NULL) IS NULL AND directory.normalize_host('  ') IS NULL
  UNION ALL
  SELECT 'normalize_host www2 + schemeless', directory.normalize_host('www2.x.edu/y') = 'x.edu'
)
SELECT
  (SELECT count(*) FROM res) + (SELECT count(*) FROM extra) AS total,
  (SELECT count(*) FROM res WHERE a_status::text IS DISTINCT FROM e_status OR a_stale IS DISTINCT FROM e_stale OR a_basis IS DISTINCT FROM e_basis)
    + (SELECT count(*) FROM extra WHERE ok IS NOT TRUE) AS failed,
  coalesce((SELECT jsonb_agg(jsonb_build_object('case', name, 'got', concat_ws('/', a_status, a_stale, a_basis), 'want', concat_ws('/', e_status, e_stale, e_basis)))
            FROM res WHERE a_status::text IS DISTINCT FROM e_status OR a_stale IS DISTINCT FROM e_stale OR a_basis IS DISTINCT FROM e_basis), '[]'::jsonb)
    || coalesce((SELECT jsonb_agg(jsonb_build_object('case', name)) FROM extra WHERE ok IS NOT TRUE), '[]'::jsonb) AS failures;
