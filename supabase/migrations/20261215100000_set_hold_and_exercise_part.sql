-- Owner (15 Dec 2026), from the trainer's feedback:
-- 1. While logging, the trainer can change an exercise's part (warm-up / workout / stretch /
--    cardio) – also for shared library exercises, which trainers can't otherwise edit.
--    Only the category changes; everything else in the shared library stays admin-only.
-- 2. A set can be reps, a timed hold (seconds held in position), or reps with a hold on each
--    rep; different sets of the same exercise can differ.

-- ---------------------------------------------------------------------------
-- 1. Exercise part
-- ---------------------------------------------------------------------------
create or replace function public.set_exercise_category(exercise uuid, new_category text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  owner uuid;
begin
  if new_category not in ('warm_up', 'workout', 'stretch', 'cardio') then
    raise exception 'Unknown part' using errcode = '22023';
  end if;
  select trainer_id into owner from public.exercises where id = exercise;
  if not found then
    raise exception 'Exercise not found' using errcode = 'P0002';
  end if;
  if not (
    public.is_admin()
    or (public.app_role() = 'trainer' and (owner is null or owner = (select auth.uid())))
  ) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  update public.exercises set category = new_category where id = exercise;
end;
$$;

revoke all on function public.set_exercise_category(uuid, text) from public, anon;
grant execute on function public.set_exercise_category(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Hold time per set
-- ---------------------------------------------------------------------------
-- With reps: seconds held on each rep. Without reps: one hold of this many seconds.
alter table public.workout_logs
  add column hold_seconds int check (hold_seconds is null or hold_seconds between 1 and 3600);
