-- PCE vs HCE tag for pre-PA students (patient care experience vs healthcare experience).
-- Additive and nullable: existing rows stay untagged, nothing else reads this column.
-- Must be applied BEFORE the app code that reads and writes it is merged.

ALTER TABLE public.experience_entries
  ADD COLUMN IF NOT EXISTS care_level text;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'experience_entries_care_level_check') THEN
    ALTER TABLE public.experience_entries
      ADD CONSTRAINT experience_entries_care_level_check CHECK (care_level IS NULL OR care_level IN ('pce', 'hce'));
  END IF;
END $$;
