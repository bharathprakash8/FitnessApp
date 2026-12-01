-- AI connector (owner, 1 Dec 2026): people can connect FitCoach to ChatGPT or Claude (the `mcp`
-- Edge Function, signed in through Supabase Auth's OAuth 2.1 server). Meals the outside AI
-- adds for them are saved with source 'assistant', so the person and their trainer can tell
-- them apart. No new tables: the connector reads and writes with the person's own token, so
-- the existing RLS policies decide what it can see and change.
alter table public.meal_logs drop constraint meal_logs_source_check;
alter table public.meal_logs
  add constraint meal_logs_source_check
  check (source in ('photo', 'text', 'manual', 'assistant'));
