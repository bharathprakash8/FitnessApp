-- Owner (8 Dec 2026): every workout is split into Warm-up, Workout, Stretch and Cardio.
-- Each exercise gets a category; the trainer can change it in the library. Logged workouts
-- are shown in that order.
alter table public.exercises
  add column category text not null default 'workout'
    check (category in ('warm_up', 'workout', 'stretch', 'cardio'));

update public.exercises set category = 'cardio' where muscle_group = 'Cardio';

update public.exercises set category = 'warm_up'
where muscle_group = 'Warm-up' or name ilike 'surya namaskar%';

-- Yoga poses, breathing and relaxation, and every "stretch" that isn't the moving warm-up.
update public.exercises set category = 'stretch'
where (muscle_group = 'Yoga' and name not ilike 'surya namaskar%')
   or (name ilike '%stretch%' and name not ilike 'dynamic stretching%');
