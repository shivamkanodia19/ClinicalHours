-- APPLIED 2026-12-02, before the app code that writes source_schedule_id / source_shift_date (tested as authenticated in a rolled-back transaction).
--
-- Confirming a recurring shift used to be lookup-then-insert, so two tabs or devices confirming at once inserted
-- the same shift twice and double-counted hours. This records which schedule + date an entry was confirmed from
-- and makes the database refuse a second copy:
--
--   * experience_entries.source_schedule_id  the schedule it came from (set null if the schedule is deleted)
--   * experience_entries.source_shift_date   the shift date it was confirmed for
--   * partial unique index on (user_id, source_schedule_id, source_shift_date) where source_schedule_id is set
--
-- Manual entries and every existing row have a null source_schedule_id, so they are outside the index: several
-- manual sessions at one place on one day stay allowed. No backfill; older rows keep matching by (place, date) in the app.
-- RLS is untouched: the existing owner-scoped insert/update policies on experience_entries still apply, and the new
-- columns add no policy and no grant. Additive and safe to re-run.

SET lock_timeout = '5s';

ALTER TABLE public.experience_entries
  ADD COLUMN IF NOT EXISTS source_schedule_id uuid REFERENCES public.shift_schedules(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS source_shift_date date;

CREATE UNIQUE INDEX IF NOT EXISTS experience_entries_shift_confirm_uniq
  ON public.experience_entries (user_id, source_schedule_id, source_shift_date)
  WHERE source_schedule_id IS NOT NULL;
