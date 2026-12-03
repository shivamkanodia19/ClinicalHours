-- Recurring shifts: a student sets "Tuesdays 4 hours at Mercy" once, then confirms each week's shift with one tap.
--
--   * shift_schedules   one row per recurring shift (weekday, hours, optional start time, start/end dates, paused flag)
--   * shift_skips       "I didn't go that day": hides one occurrence of one schedule
--
-- There is no server job. The app computes which shifts are waiting for confirmation from the schedule and the
-- student's existing experience_entries. Confirming creates an ordinary experience_entries row.
-- Owner-only access. Nothing here sends email or schedules anything. Safe to re-run.
-- Apply BEFORE the app code that reads these tables is merged (the app hides the feature if they are missing,
-- but students cannot use it until this is applied).

CREATE TABLE IF NOT EXISTS public.shift_schedules (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  opportunity_id   uuid REFERENCES public.opportunities(id) ON DELETE SET NULL,
  organization_name text NOT NULL CHECK (char_length(btrim(organization_name)) BETWEEN 1 AND 200),
  activity_type    text NOT NULL DEFAULT 'clinical_volunteering',
  care_level       text CHECK (care_level IS NULL OR care_level IN ('pce', 'hce')),
  weekday          smallint NOT NULL CHECK (weekday BETWEEN 0 AND 6),  -- 0 = Sunday ... 6 = Saturday
  start_time       time,
  hours            numeric(4,2) NOT NULL CHECK (hours > 0 AND hours <= 24),
  starts_on        date NOT NULL DEFAULT current_date,
  ends_on          date,
  paused           boolean NOT NULL DEFAULT false,
  created_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT shift_schedules_dates_check CHECK (ends_on IS NULL OR ends_on >= starts_on)
);
CREATE INDEX IF NOT EXISTS shift_schedules_user_idx ON public.shift_schedules (user_id);

ALTER TABLE public.shift_schedules ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS shift_schedules_owner_all ON public.shift_schedules;
CREATE POLICY shift_schedules_owner_all ON public.shift_schedules
  FOR ALL TO authenticated
  USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));
REVOKE ALL ON public.shift_schedules FROM anon;

CREATE TABLE IF NOT EXISTS public.shift_skips (
  schedule_id uuid NOT NULL REFERENCES public.shift_schedules(id) ON DELETE CASCADE,
  shift_date  date NOT NULL,
  PRIMARY KEY (schedule_id, shift_date)
);

ALTER TABLE public.shift_skips ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS shift_skips_owner_all ON public.shift_skips;
CREATE POLICY shift_skips_owner_all ON public.shift_skips
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.shift_schedules s WHERE s.id = schedule_id AND s.user_id = (SELECT auth.uid())))
  WITH CHECK (EXISTS (SELECT 1 FROM public.shift_schedules s WHERE s.id = schedule_id AND s.user_id = (SELECT auth.uid())));
REVOKE ALL ON public.shift_skips FROM anon;
