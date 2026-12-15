-- Owner (15 Dec 2026), from the trainer's feedback:
-- 1. A set can be reps only, a hold only (seconds held in position) or reps + hold, and the
--    sets of one exercise can differ. New column workout_logs.hold_seconds.
-- 2. While logging, a trainer can change an exercise's part (warm-up / workout / stretch /
--    cardio) – also for exercises in the shared library, which trainers otherwise can't edit.

alter table public.workout_logs
  add column hold_seconds int check (hold_seconds is null or hold_seconds between 1 and 3600);

comment on column public.workout_logs.hold_seconds is
  'Seconds held in position (plank, wall sit, pause). With reps = reps + hold; alone = a hold.';

-- Changes only the category. Admin: any exercise. Trainer: their own and shared ones
-- (not another trainer's own). Clients: never.
create or replace function public.set_exercise_category(p_exercise uuid, p_category text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  owner uuid;
begin
  if p_category not in ('warm_up', 'workout', 'stretch', 'cardio') then
    raise exception 'Unknown exercise type' using errcode = '22023';
  end if;
  select trainer_id into owner from public.exercises where id = p_exercise;
  if not found then
    raise exception 'Exercise not found' using errcode = 'P0002';
  end if;
  if not (
    public.is_admin()
    or (public.app_role() = 'trainer' and (owner is null or owner = auth.uid()))
  ) then
    raise exception 'Not allowed to change this exercise' using errcode = '42501';
  end if;
  update public.exercises set category = p_category where id = p_exercise;
end;
$$;

revoke all on function public.set_exercise_category(uuid, text) from public, anon;
grant execute on function public.set_exercise_category(uuid, text) to authenticated;
