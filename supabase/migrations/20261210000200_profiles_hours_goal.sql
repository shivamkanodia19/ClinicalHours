-- Hours goal follows the student across devices (was localStorage-only).
-- Additive and nullable: null means "never set", and the app falls back to the path default.
-- Already applied in production; this file keeps the repo in step. Idempotent.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS hours_goal integer;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'profiles_hours_goal_check') THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_hours_goal_check CHECK (hours_goal IS NULL OR (hours_goal BETWEEN 1 AND 9999));
  END IF;
END $$;
