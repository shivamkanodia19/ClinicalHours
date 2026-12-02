-- profiles.pre_med_track holds a path key (pre_med, pre_pa, pre_nursing, pre_dental, high_school, other), but many
-- older rows hold free text ("Traditional", "Pre-PA Track", "PA School"). Map only the unambiguous strings; leave
-- everything else (long sentences, "Post-bacc", "pre vet", NULL, empty) alone. Mirrors legacyPath() in src/lib/path.ts.
-- Idempotent: a mapped row now holds a key, which none of the patterns match.

UPDATE public.profiles SET pre_med_track = CASE
  WHEN lower(btrim(pre_med_track)) ~ '^(pre[ -]?pa( track)?|pa( school)?|pre[ -]?physician assistant)$' THEN 'pre_pa'
  WHEN lower(btrim(pre_med_track)) ~ '^(pre[ -]?dental( track)?|dentistry|dental( school)?|traditional pre[ -]?dental)$' THEN 'pre_dental'
  WHEN lower(btrim(pre_med_track)) ~ '^(pre[ -]?nursing( track)?|nursing)$' THEN 'pre_nursing'
  WHEN lower(btrim(pre_med_track)) ~ '^(pre[ -]?med(ical)?( track)?|traditional|traditonal|tradititonal|trad|md)$' THEN 'pre_med'
END
WHERE pre_med_track IS NOT NULL
  AND pre_med_track NOT IN ('pre_med','pre_pa','pre_nursing','pre_dental','high_school','other')
  AND (
    lower(btrim(pre_med_track)) ~ '^(pre[ -]?pa( track)?|pa( school)?|pre[ -]?physician assistant)$'
    OR lower(btrim(pre_med_track)) ~ '^(pre[ -]?dental( track)?|dentistry|dental( school)?|traditional pre[ -]?dental)$'
    OR lower(btrim(pre_med_track)) ~ '^(pre[ -]?nursing( track)?|nursing)$'
    OR lower(btrim(pre_med_track)) ~ '^(pre[ -]?med(ical)?( track)?|traditional|traditonal|tradititonal|trad|md)$'
  );
