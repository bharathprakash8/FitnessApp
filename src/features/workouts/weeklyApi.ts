import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { TablesInsert, TablesUpdate } from '../../lib/database.types';
import { supabase } from '../../lib/supabase';
import type { Place, TemplateExerciseFull, WeekPlanFull, WorkoutTemplateFull } from './model';

/**
 * Trainer's library: workouts (groups of exercises) and weekly plans (Mon..Sun of workouts).
 * Assigning a weekly plan gives each client their own copy (assign_week_plan in the database).
 */
export const templatesKey = (trainerId: string | undefined) =>
  ['workout-templates', trainerId] as const;
export const templateKey = (id: string | undefined) => ['workout-template', id] as const;
export const weekPlansKey = (trainerId: string | undefined) => ['week-plans', trainerId] as const;
export const weekPlanKey = (id: string | undefined) => ['week-plan', id] as const;
export const weekPlanClientsKey = (id: string | undefined) => ['week-plan-clients', id] as const;

const TEMPLATE_SELECT = '*, workout_template_exercises(*, exercises(*))';
const WEEK_SELECT = `*, week_plan_days(*, workout_templates(${TEMPLATE_SELECT}))`;

const byOrder = <T extends { sort_order: number; created_at: string }>(a: T, b: T) =>
  a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at);

export function sortTemplate(t: WorkoutTemplateFull): WorkoutTemplateFull {
  return { ...t, workout_template_exercises: [...t.workout_template_exercises].sort(byOrder) };
}

function sortWeek(w: WeekPlanFull): WeekPlanFull {
  return {
    ...w,
    week_plan_days: [...w.week_plan_days]
      .sort((a, b) => a.weekday - b.weekday || byOrder(a, b))
      .map((d) => ({ ...d, workout_templates: sortTemplate(d.workout_templates) })),
  };
}

const check = ({ error }: { error: unknown }) => {
  if (error) throw error;
};

// ---------------------------------------------------------------------------
// Workouts
// ---------------------------------------------------------------------------

export function useTemplates(trainerId: string | undefined) {
  return useQuery({
    queryKey: templatesKey(trainerId),
    enabled: Boolean(trainerId),
    queryFn: async (): Promise<WorkoutTemplateFull[]> => {
      const { data, error } = await supabase
        .from('workout_templates')
        .select(TEMPLATE_SELECT)
        .eq('trainer_id', trainerId!)
        .order('name');
      if (error) throw error;
      return (data as unknown as WorkoutTemplateFull[]).map(sortTemplate);
    },
  });
}

export function useTemplate(id: string | undefined) {
  return useQuery({
    queryKey: templateKey(id),
    enabled: Boolean(id),
    queryFn: async (): Promise<WorkoutTemplateFull | null> => {
      const { data, error } = await supabase
        .from('workout_templates')
        .select(TEMPLATE_SELECT)
        .eq('id', id!)
        .maybeSingle();
      if (error) throw error;
      return data ? sortTemplate(data as unknown as WorkoutTemplateFull) : null;
    },
  });
}

/** Every change to a workout refreshes it, the workout list and weekly plans that use it. */
export function useLibraryMutation<T>(fn: (input: T) => Promise<void>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () =>
      Promise.all(
        ['workout-template', 'workout-templates', 'week-plan', 'week-plans'].map((k) =>
          qc.invalidateQueries({ queryKey: [k] }),
        ),
      ),
  });
}

export const templateApi = {
  async create(trainerId: string, name: string, place: Place): Promise<string> {
    const { data, error } = await supabase
      .from('workout_templates')
      .insert({ trainer_id: trainerId, name, place })
      .select('id')
      .single();
    if (error) throw error;
    return data.id;
  },
  update: async (id: string, fields: TablesUpdate<'workout_templates'>) =>
    check(
      await supabase
        .from('workout_templates')
        .update({ ...fields, updated_at: new Date().toISOString() })
        .eq('id', id),
    ),
  remove: async (id: string) =>
    check(await supabase.from('workout_templates').delete().eq('id', id)),
  addExercise: async (row: TablesInsert<'workout_template_exercises'>) =>
    check(await supabase.from('workout_template_exercises').insert(row)),
  updateExercise: async (id: string, fields: TablesUpdate<'workout_template_exercises'>) =>
    check(await supabase.from('workout_template_exercises').update(fields).eq('id', id)),
  removeExercise: async (id: string) =>
    check(await supabase.from('workout_template_exercises').delete().eq('id', id)),

  async duplicate(t: WorkoutTemplateFull, trainerId: string): Promise<string> {
    const id = await templateApi.create(
      trainerId,
      `${t.name} (copy)`.slice(0, 60),
      t.place as Place,
    );
    if (t.notes) await templateApi.update(id, { notes: t.notes });
    if (t.workout_template_exercises.length) {
      check(
        await supabase.from('workout_template_exercises').insert(
          t.workout_template_exercises.map((x: TemplateExerciseFull) => ({
            template_id: id,
            exercise_id: x.exercise_id,
            sort_order: x.sort_order,
            sets: x.sets,
            reps: x.reps,
            rest_seconds: x.rest_seconds,
            notes: x.notes,
          })),
        ),
      );
    }
    return id;
  },
};

// ---------------------------------------------------------------------------
// Weekly plans
// ---------------------------------------------------------------------------

export function useWeekPlans(trainerId: string | undefined) {
  return useQuery({
    queryKey: weekPlansKey(trainerId),
    enabled: Boolean(trainerId),
    queryFn: async (): Promise<WeekPlanFull[]> => {
      const { data, error } = await supabase
        .from('week_plans')
        .select(WEEK_SELECT)
        .eq('trainer_id', trainerId!)
        .order('updated_at', { ascending: false });
      if (error) throw error;
      return (data as unknown as WeekPlanFull[]).map(sortWeek);
    },
  });
}

export function useWeekPlan(id: string | undefined) {
  return useQuery({
    queryKey: weekPlanKey(id),
    enabled: Boolean(id),
    queryFn: async (): Promise<WeekPlanFull | null> => {
      const { data, error } = await supabase
        .from('week_plans')
        .select(WEEK_SELECT)
        .eq('id', id!)
        .maybeSingle();
      if (error) throw error;
      return data ? sortWeek(data as unknown as WeekPlanFull) : null;
    },
  });
}

export const weekPlanApi = {
  async create(trainerId: string, name: string): Promise<string> {
    const { data, error } = await supabase
      .from('week_plans')
      .insert({ trainer_id: trainerId, name })
      .select('id')
      .single();
    if (error) throw error;
    return data.id;
  },
  update: async (id: string, fields: TablesUpdate<'week_plans'>) =>
    check(
      await supabase
        .from('week_plans')
        .update({ ...fields, updated_at: new Date().toISOString() })
        .eq('id', id),
    ),
  remove: async (id: string) => check(await supabase.from('week_plans').delete().eq('id', id)),
  addDay: async (weekPlanId: string, weekday: number, templateId: string, sortOrder: number) =>
    check(
      await supabase.from('week_plan_days').insert({
        week_plan_id: weekPlanId,
        weekday,
        template_id: templateId,
        sort_order: sortOrder,
      }),
    ),
  removeDay: async (id: string) =>
    check(await supabase.from('week_plan_days').delete().eq('id', id)),

  async duplicate(w: WeekPlanFull, trainerId: string): Promise<string> {
    const id = await weekPlanApi.create(trainerId, `${w.name} (copy)`.slice(0, 80));
    if (w.description) await weekPlanApi.update(id, { description: w.description });
    if (w.week_plan_days.length) {
      check(
        await supabase.from('week_plan_days').insert(
          w.week_plan_days.map((d) => ({
            week_plan_id: id,
            weekday: d.weekday,
            template_id: d.template_id,
            sort_order: d.sort_order,
          })),
        ),
      );
    }
    return id;
  },
};

/** People whose current plan is a copy of this weekly plan. */
export function useWeekPlanClients(weekPlanId: string | undefined) {
  return useQuery({
    queryKey: weekPlanClientsKey(weekPlanId),
    enabled: Boolean(weekPlanId),
    queryFn: async (): Promise<string[]> => {
      const { data, error } = await supabase
        .from('plan_assignments')
        .select('client_id, workout_plans!inner(week_plan_id)')
        .eq('is_active', true)
        .eq('workout_plans.week_plan_id', weekPlanId!);
      if (error) throw error;
      return data.map((r) => r.client_id);
    },
  });
}

/** Give each person their own copy of a weekly plan (replaces their current plan). */
export function useAssignWeekPlan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      weekPlanId: string;
      clientIds: string[];
      startDate: string;
      weeks: number | null;
    }) => {
      const { error } = await supabase.rpc('assign_week_plan', {
        p_week: input.weekPlanId,
        p_clients: input.clientIds,
        p_start: input.startDate,
        ...(input.weeks ? { p_weeks: input.weeks } : {}),
      });
      if (error) throw error;
    },
    onSuccess: () =>
      Promise.all(
        ['assignment', 'plans', 'plan-assignments', 'week-plan-clients', 'plan'].map((k) =>
          qc.invalidateQueries({ queryKey: [k] }),
        ),
      ),
  });
}

/** End a person's current plan (no plan afterwards). */
export function useEndPlan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (clientId: string) => {
      check(
        await supabase
          .from('plan_assignments')
          .update({ is_active: false })
          .eq('client_id', clientId)
          .eq('is_active', true),
      );
    },
    onSuccess: () =>
      Promise.all(
        ['assignment', 'plans', 'plan-assignments', 'week-plan-clients'].map((k) =>
          qc.invalidateQueries({ queryKey: [k] }),
        ),
      ),
  });
}

export type TrainingMode = 'in_person' | 'online';
export type TrainingPlace = 'gym' | 'home';

/** In person / online and gym / home, set by the person, their trainer or an admin. */
export function useSetTrainingSetup() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      clientId: string;
      mode: TrainingMode | null;
      place: TrainingPlace | null;
    }) => {
      const { error } = await supabase.rpc('set_training_setup', {
        p_client: input.clientId,
        p_mode: input.mode as string,
        p_place: input.place as string,
      });
      if (error) throw error;
    },
    onSuccess: () =>
      Promise.all(
        ['profiles', 'profile', 'trainer'].map((k) => qc.invalidateQueries({ queryKey: [k] })),
      ),
  });
}
