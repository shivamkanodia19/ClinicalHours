-- profiles.city was saved by Settings as the raw picker text ("Bryan, Texas"), so a search for city "Bryan" found
-- nothing and email_eligible() returned the combined text. Strip a trailing ", <US state name or code>" from city and
-- fill state (as a code) when it is empty. Only touches rows whose suffix is a real US state and whose existing
-- state, if any, agrees with it. Idempotent: a cleaned row has no suffix left to match.

WITH states(name, code) AS (
  VALUES
  ('alabama','AL'),('alaska','AK'),('arizona','AZ'),('arkansas','AR'),('california','CA'),('colorado','CO'),
  ('connecticut','CT'),('delaware','DE'),('florida','FL'),('georgia','GA'),('hawaii','HI'),('idaho','ID'),
  ('illinois','IL'),('indiana','IN'),('iowa','IA'),('kansas','KS'),('kentucky','KY'),('louisiana','LA'),
  ('maine','ME'),('maryland','MD'),('massachusetts','MA'),('michigan','MI'),('minnesota','MN'),
  ('mississippi','MS'),('missouri','MO'),('montana','MT'),('nebraska','NE'),('nevada','NV'),
  ('new hampshire','NH'),('new jersey','NJ'),('new mexico','NM'),('new york','NY'),
  ('north carolina','NC'),('north dakota','ND'),('ohio','OH'),('oklahoma','OK'),('oregon','OR'),
  ('pennsylvania','PA'),('rhode island','RI'),('south carolina','SC'),('south dakota','SD'),
  ('tennessee','TN'),('texas','TX'),('utah','UT'),('vermont','VT'),('virginia','VA'),('washington','WA'),
  ('west virginia','WV'),('wisconsin','WI'),('wyoming','WY'),('district of columbia','DC')
),
cand AS (
  SELECT p.id,
         btrim(regexp_replace(p.city, ',[^,]*$', '')) AS new_city,
         s.code
  FROM public.profiles p
  JOIN states s
    ON lower(btrim(substring(p.city FROM ',([^,]*)$'))) IN (s.name, lower(s.code))
  WHERE p.city LIKE '%,%'
    AND btrim(regexp_replace(p.city, ',[^,]*$', '')) <> ''
    AND (p.state IS NULL OR btrim(p.state) = ''
         OR lower(btrim(p.state)) IN (s.name, lower(s.code)))
)
UPDATE public.profiles p
SET city = c.new_city,
    state = CASE WHEN p.state IS NULL OR btrim(p.state) = '' THEN c.code ELSE p.state END
FROM cand c
WHERE p.id = c.id;
