-- Owner (15 Dec 2026), from the trainer:
-- 1. The trainer can change an exercise's type (Warm-up / Workout / Stretch / Cardio) while
--    logging. Saved on the logged sets, so it doesn't change the shared library; null = the
--    exercise's own category. The next time he logs that exercise the app reuses his choice.
-- 2. A set can be reps only, a hold only (seconds held in position) or reps plus a hold, and
--    sets of the same exercise can differ.
-- Existing row policies (client / trainer change only what they logged) cover both columns.
alter table public.workout_logs
  add column category text
    check (category in ('warm_up', 'workout', 'stretch', 'cardio')),
  add column hold_sec integer
    check (hold_sec > 0 and hold_sec <= 3600);

comment on column public.workout_logs.category is
  'Type chosen while logging; null = exercises.category.';
comment on column public.workout_logs.hold_sec is
  'Seconds held in position for this set (alone or with reps).';
