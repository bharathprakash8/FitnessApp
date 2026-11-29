-- Workouts restructure (owner + trainer, 29 Nov 2026).
--   Exercise  – gets the muscles it works (main / helper) and where it can be done.
--   Workout   – a reusable group of exercises (workout_templates), built by a trainer.
--   Weekly plan – Mon..Sun, each day one or more workouts or rest (week_plans).
--   Assigning a weekly plan gives each client their OWN copy (workout_plans.client_id),
--   which the trainer can then change for that client. The copy uses the existing
--   plan_days / plan_exercises tables, so logging, history and the AI coach keep working.
--   Plans whose days have no weekday are the older rotating plans and keep working too.
--   Clients get a training setup: in person / online, gym / home.

-- ---------------------------------------------------------------------------
-- Muscles
-- ---------------------------------------------------------------------------
create function public.muscle_keys()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array[
    'chest', 'front_delts', 'side_delts', 'rear_delts', 'traps', 'upper_back', 'lats',
    'lower_back', 'biceps', 'triceps', 'forearms', 'abs', 'obliques', 'glutes', 'quads',
    'hamstrings', 'adductors', 'abductors', 'calves'
  ]::text[]
$$;

alter table public.exercises
  add column primary_muscles text[] not null default '{}',
  add column secondary_muscles text[] not null default '{}',
  add column place text not null default 'both' check (place in ('gym', 'home', 'both'));

alter table public.exercises
  add constraint exercises_muscles_known check (
    primary_muscles <@ public.muscle_keys() and secondary_muscles <@ public.muscle_keys()
    and cardinality(primary_muscles) <= 6 and cardinality(secondary_muscles) <= 8
  );

-- Where the existing shared exercises can be done.
update public.exercises set place = 'gym'
where trainer_id is null
  and (equipment ilike any (array['%machine%', '%cable%', '%barbell%', '%kettlebell%', 'bar', 'bar or table', 'bike']));

-- Muscles of the existing shared exercises (yoga and cardio stay without muscles).
update public.exercises e set primary_muscles = m.p::text[], secondary_muscles = m.s::text[]
from (values
  ('Bench dip', '{triceps}', '{chest,front_delts}'),
  ('Dumbbell biceps curl', '{biceps}', '{forearms}'),
  ('Hammer curl', '{biceps,forearms}', '{}'),
  ('Overhead triceps extension', '{triceps}', '{}'),
  ('Triceps pushdown', '{triceps}', '{}'),
  ('Barbell row', '{lats,upper_back}', '{rear_delts,biceps,lower_back}'),
  ('Inverted row', '{upper_back,lats}', '{biceps,rear_delts}'),
  ('Lat pulldown', '{lats}', '{biceps,upper_back}'),
  ('One-arm dumbbell row', '{lats,upper_back}', '{biceps,rear_delts}'),
  ('Pull-up', '{lats}', '{biceps,upper_back}'),
  ('Seated cable row', '{upper_back,lats}', '{biceps,rear_delts}'),
  ('Deadlift', '{hamstrings,glutes,lower_back}', '{quads,traps,forearms}'),
  ('Heel raises (holding a chair)', '{calves}', '{}'),
  ('Standing calf raise', '{calves}', '{}'),
  ('Barbell bench press', '{chest}', '{front_delts,triceps}'),
  ('Dumbbell chest fly', '{chest}', '{front_delts}'),
  ('Incline dumbbell press', '{chest,front_delts}', '{triceps}'),
  ('Knee push-up', '{chest}', '{triceps,front_delts}'),
  ('Push-up', '{chest}', '{triceps,front_delts,abs}'),
  ('Wall push-up', '{chest}', '{triceps,front_delts}'),
  ('Crunch', '{abs}', '{}'),
  ('Mountain climbers', '{abs}', '{front_delts,quads}'),
  ('Plank', '{abs}', '{obliques,front_delts}'),
  ('Side plank', '{obliques}', '{abs,abductors}'),
  ('Burpee', '{quads,chest}', '{front_delts,triceps,abs,glutes}'),
  ('Standing march (holding a chair)', '{}', '{quads,abs}'),
  ('Barbell hip thrust', '{glutes}', '{hamstrings}'),
  ('Glute bridge', '{glutes}', '{hamstrings,lower_back}'),
  ('Kettlebell swing', '{glutes,hamstrings}', '{lower_back,front_delts,forearms}'),
  ('Lying leg curl', '{hamstrings}', '{}'),
  ('Romanian deadlift', '{hamstrings,glutes}', '{lower_back,forearms}'),
  ('Barbell back squat', '{quads,glutes}', '{hamstrings,adductors,lower_back}'),
  ('Bodyweight squat', '{quads,glutes}', '{hamstrings}'),
  ('Bulgarian split squat', '{quads,glutes}', '{hamstrings,adductors}'),
  ('Goblet squat', '{quads,glutes}', '{adductors,abs}'),
  ('Leg press', '{quads,glutes}', '{hamstrings}'),
  ('Reverse lunge', '{quads,glutes}', '{hamstrings,adductors}'),
  ('Walking lunge', '{quads,glutes}', '{hamstrings,adductors}'),
  ('Sit-to-stand (chair squat)', '{quads,glutes}', '{}'),
  ('Step-up', '{quads,glutes}', '{hamstrings,calves}'),
  ('Wall sit', '{quads}', '{glutes}'),
  ('Leg extension', '{quads}', '{}'),
  ('Seated knee extension', '{quads}', '{}'),
  ('Face pull', '{rear_delts}', '{upper_back,traps}'),
  ('Lateral raise', '{side_delts}', '{traps}'),
  ('Overhead press', '{front_delts,side_delts}', '{triceps,traps}'),
  ('Rear delt fly', '{rear_delts}', '{upper_back}'),
  ('Seated arm raises', '{front_delts,side_delts}', '{}'),
  ('Seated dumbbell shoulder press', '{front_delts,side_delts}', '{triceps}')
) as m(name, p, s)
where e.trainer_id is null and e.name = m.name;

-- ---------------------------------------------------------------------------
-- Training setup per person
-- ---------------------------------------------------------------------------
alter table public.profiles
  add column training_mode text check (training_mode in ('in_person', 'online')),
  add column training_place text check (training_place in ('gym', 'home'));

-- The person, their trainer or an admin sets it.
create function public.set_training_setup(p_client uuid, p_mode text, p_place text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (public.is_admin() or public.is_trainer_of(p_client) or p_client = (select auth.uid())) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  update public.profiles
  set training_mode = p_mode, training_place = p_place
  where id = p_client;
end;
$$;

revoke all on function public.set_training_setup(uuid, text, text) from public, anon;
grant execute on function public.set_training_setup(uuid, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Workouts (reusable groups of exercises)
-- ---------------------------------------------------------------------------
create table public.workout_templates (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  name text not null check (length(name) between 1 and 60),
  place text not null default 'gym' check (place in ('gym', 'home', 'both')),
  notes text check (notes is null or length(notes) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.workout_template_exercises (
  id uuid primary key default gen_random_uuid(),
  template_id uuid not null references public.workout_templates (id) on delete cascade,
  exercise_id uuid not null references public.exercises (id) on delete restrict,
  sort_order int not null default 0,
  sets int not null default 3 check (sets between 1 and 20),
  reps text check (reps is null or length(reps) <= 20),
  rest_seconds int not null default 60 check (rest_seconds between 0 and 600),
  notes text check (notes is null or length(notes) <= 500),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Weekly plans (Mon..Sun, each day one or more workouts; a day with none is rest)
-- ---------------------------------------------------------------------------
create table public.week_plans (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  name text not null check (length(name) between 1 and 80),
  description text check (description is null or length(description) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.week_plan_days (
  id uuid primary key default gen_random_uuid(),
  week_plan_id uuid not null references public.week_plans (id) on delete cascade,
  weekday smallint not null check (weekday between 1 and 7), -- 1 = Monday … 7 = Sunday
  template_id uuid not null references public.workout_templates (id) on delete cascade,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

alter table public.workout_templates enable row level security;
alter table public.workout_template_exercises enable row level security;
alter table public.week_plans enable row level security;
alter table public.week_plan_days enable row level security;

revoke all on public.workout_templates, public.workout_template_exercises, public.week_plans,
  public.week_plan_days from anon;

create index workout_templates_trainer_idx on public.workout_templates (trainer_id);
create index workout_template_exercises_template_idx
  on public.workout_template_exercises (template_id, sort_order);
create index workout_template_exercises_exercise_idx on public.workout_template_exercises (exercise_id);
create index week_plans_trainer_idx on public.week_plans (trainer_id);
create index week_plan_days_plan_idx on public.week_plan_days (week_plan_id, weekday, sort_order);
create index week_plan_days_template_idx on public.week_plan_days (template_id);

create function public.template_owner(t uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select trainer_id from public.workout_templates where id = t
$$;

create function public.week_plan_owner(w uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select trainer_id from public.week_plans where id = w
$$;

-- Owner checks use the row's own columns (see fix_workout_plans_select: INSERT … RETURNING).
create policy "workout_templates_all" on public.workout_templates
  for all to authenticated
  using ((trainer_id = (select auth.uid()) and public.app_role() = 'trainer') or public.is_admin())
  with check ((trainer_id = (select auth.uid()) and public.app_role() = 'trainer') or public.is_admin());

create policy "workout_template_exercises_all" on public.workout_template_exercises
  for all to authenticated
  using (
    (public.template_owner(template_id) = (select auth.uid()) and public.app_role() = 'trainer')
    or public.is_admin()
  )
  with check (
    (public.template_owner(template_id) = (select auth.uid()) and public.app_role() = 'trainer')
    or public.is_admin()
  );

create policy "week_plans_all" on public.week_plans
  for all to authenticated
  using ((trainer_id = (select auth.uid()) and public.app_role() = 'trainer') or public.is_admin())
  with check ((trainer_id = (select auth.uid()) and public.app_role() = 'trainer') or public.is_admin());

create policy "week_plan_days_all" on public.week_plan_days
  for all to authenticated
  using (
    (public.week_plan_owner(week_plan_id) = (select auth.uid()) and public.app_role() = 'trainer')
    or public.is_admin()
  )
  with check (
    (public.week_plan_owner(week_plan_id) = (select auth.uid()) and public.app_role() = 'trainer')
    or public.is_admin()
  );

-- A workout may only use shared exercises or the workout trainer's own.
create function public.check_template_exercise()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  ex_trainer uuid;
begin
  select trainer_id into ex_trainer from public.exercises where id = new.exercise_id;
  if ex_trainer is not null and ex_trainer <> public.template_owner(new.template_id) then
    raise exception 'This exercise belongs to another trainer' using errcode = '42501';
  end if;
  if (select count(*) from public.workout_template_exercises
      where template_id = new.template_id and id <> new.id) >= 30 then
    raise exception 'A workout can have up to 30 exercises' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger check_template_exercise
  before insert or update on public.workout_template_exercises
  for each row execute function public.check_template_exercise();

-- A weekly plan may only use the same trainer's workouts.
create function public.check_week_plan_day()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if public.template_owner(new.template_id) is distinct from public.week_plan_owner(new.week_plan_id) then
    raise exception 'This workout belongs to another trainer' using errcode = '42501';
  end if;
  if (select count(*) from public.week_plan_days
      where week_plan_id = new.week_plan_id and weekday = new.weekday and id <> new.id) >= 3 then
    raise exception 'Up to 3 workouts per day' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger check_week_plan_day
  before insert or update on public.week_plan_days
  for each row execute function public.check_week_plan_day();

-- ---------------------------------------------------------------------------
-- Client copies of a weekly plan
-- ---------------------------------------------------------------------------
alter table public.workout_plans
  add column client_id uuid references public.profiles (id) on delete cascade,
  add column week_plan_id uuid references public.week_plans (id) on delete set null;

alter table public.plan_days
  add column weekday smallint check (weekday between 1 and 7),
  add column template_id uuid references public.workout_templates (id) on delete set null;

alter table public.plan_assignments
  add column end_date date check (end_date is null or end_date >= start_date);

create index workout_plans_client_idx on public.workout_plans (client_id) where client_id is not null;

-- The client's current trainer may read and edit the client's own copy too (e.g. after the
-- admin moves the client to another trainer).
create or replace function public.can_read_plan(plan uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_admin()
    or (public.app_role() = 'trainer' and public.plan_owner(plan) = (select auth.uid()))
    or (public.app_role() = 'client' and exists (
      select 1 from public.plan_assignments pa
      where pa.plan_id = plan and pa.client_id = (select auth.uid())
    ))
    or exists (
      select 1 from public.workout_plans p
      where p.id = plan and p.client_id is not null and public.is_trainer_of(p.client_id)
    )
$$;

create or replace function public.can_edit_plan(plan uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_admin()
    or (public.app_role() = 'trainer' and public.plan_owner(plan) = (select auth.uid()))
    or exists (
      select 1 from public.workout_plans p
      where p.id = plan and p.client_id is not null and public.is_trainer_of(p.client_id)
    )
$$;

drop policy "workout_plans_select" on public.workout_plans;

create policy "workout_plans_select" on public.workout_plans
  for select to authenticated
  using (
    (trainer_id = (select auth.uid()) and public.app_role() = 'trainer')
    or public.is_admin()
    or (client_id is not null and public.is_trainer_of(client_id))
    or (public.app_role() = 'client' and exists (
      select 1 from public.plan_assignments pa
      where pa.plan_id = workout_plans.id and pa.client_id = (select auth.uid())
    ))
  );

-- Give each client their own copy of a weekly plan and make it their active plan.
-- p_weeks null = until changed.
create function public.assign_week_plan(
  p_week uuid,
  p_clients uuid[],
  p_start date,
  p_weeks int default null
)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  w record;
  c uuid;
  d record;
  v_plan uuid;
  v_day uuid;
  i int;
  n int := 0;
begin
  select id, trainer_id, name, description into w from public.week_plans where id = p_week;
  if w.id is null then
    raise exception 'Weekly plan not found' using errcode = 'P0002';
  end if;
  if not (public.is_admin() or (public.app_role() = 'trainer' and w.trainer_id = (select auth.uid()))) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if p_weeks is not null and (p_weeks < 1 or p_weeks > 52) then
    raise exception 'Weeks must be 1–52' using errcode = 'P0001';
  end if;
  if p_start is null or p_start < current_date - 7 or p_start > current_date + 90 then
    raise exception 'Start date must be within the last week or the next 90 days' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.week_plan_days where week_plan_id = p_week) then
    raise exception 'This weekly plan has no workouts yet' using errcode = 'P0001';
  end if;
  if coalesce(cardinality(p_clients), 0) = 0 or cardinality(p_clients) > 50 then
    raise exception 'Pick 1–50 people' using errcode = 'P0001';
  end if;

  foreach c in array p_clients loop
    if not (
      public.is_admin()
      or public.is_trainer_of(c)
      or (c = (select auth.uid()) and public.app_role() = 'trainer')
    ) then
      raise exception 'Not your client' using errcode = '42501';
    end if;

    insert into public.workout_plans (trainer_id, name, description, client_id, week_plan_id)
    values (w.trainer_id, w.name, w.description, c, w.id)
    returning id into v_plan;

    i := 0;
    for d in
      select wd.weekday, wd.template_id, t.name
      from public.week_plan_days wd
      join public.workout_templates t on t.id = wd.template_id
      where wd.week_plan_id = p_week
      order by wd.weekday, wd.sort_order, wd.created_at
    loop
      insert into public.plan_days (plan_id, day_index, title, weekday, template_id)
      values (v_plan, i, left(d.name, 60), d.weekday, d.template_id)
      returning id into v_day;
      i := i + 1;

      insert into public.plan_exercises
        (plan_day_id, exercise_id, sort_order, sets, reps, rest_seconds, notes)
      select v_day, exercise_id, sort_order, sets, reps, rest_seconds, notes
      from public.workout_template_exercises
      where template_id = d.template_id;
    end loop;

    -- The trigger ends the client's previous plan.
    insert into public.plan_assignments (plan_id, client_id, start_date, end_date, assigned_by)
    values (
      v_plan, c, p_start,
      case when p_weeks is null then null else p_start + p_weeks * 7 - 1 end,
      (select auth.uid())
    );
    n := n + 1;
  end loop;
  return n;
end;
$$;

revoke all on function public.assign_week_plan(uuid, uuid[], date, int) from public, anon;
grant execute on function public.assign_week_plan(uuid, uuid[], date, int) to authenticated;
