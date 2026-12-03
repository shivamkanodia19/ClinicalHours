-- Reliability audit second pass, L5: hours rows can hold impossible values. Idempotent. Applied by hand:
--   supabase db query --linked --project-ref txtzthvqbmcfciujrbpk -f supabase/migrations/20261220000600_hours_positive.sql
-- New and edited rows must have hours above 0. NOT VALID: the 2 existing zero-hour rows are left as they are (repairing
-- students' data is an owner decision), but any write to them must now set hours above 0.
-- No upper cap: imported totals for a whole period are legitimately more than 24 hours (6 live rows).
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.experience_entries'::regclass AND conname = 'experience_entries_hours_positive'
  ) THEN
    ALTER TABLE public.experience_entries
      ADD CONSTRAINT experience_entries_hours_positive CHECK (hours IS NULL OR hours > 0) NOT VALID;
  END IF;
END $$;
