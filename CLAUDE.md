# FitCoach – Claude Code Instructions

This single file contains everything: Part 1 is the rules, Part 2 is the full build plan.

# Part 1 – Rules for Claude Code

You are building **FitCoach**, a private fitness coaching app. The full specification, schema and milestones are in Part 2 of this file. Read it before starting any milestone, and update the **Status** table at the end of this file when a milestone is done.

## The owner
- The owner (Bharath) is not a full-time developer. Explain what you are doing in plain language, keep steps short, and tell him exactly what to click or type when he must act (dashboards, keys, phone testing).
- Ask before making decisions not covered by this file. Offer a recommended option.
- Never ask him to paste secret keys into this chat. When a secret is needed, give him the exact command (e.g. `npx supabase secrets set GEMINI_API_KEY=`) to run himself in a separate terminal.

## Product in one paragraph
One admin creates trainers and clients and maps each client to one trainer. Trainers plan workouts, set calorie targets, run in-person or Google Meet sessions and review their clients. Clients (about 20, all friends, not charged) log food by photo or text (Gemini estimates calories), log workouts, and get calories burnt from their phone. Android users install an APK (Capacitor); iPhone users use the same app as a PWA from Safari's "Add to Home Screen". The whole thing must run for a year at about ₹0.

## Stack (do not change without asking)
- **Frontend:** React 18+ with TypeScript (strict), Vite, Ionic React, React Router, TanStack Query, `vite-plugin-pwa`
- **Android:** Capacitor (same codebase) with Health Connect, Local Notifications, Push Notifications, Camera plugins
- **Backend:** Supabase – Postgres with Row Level Security, Auth (email OTP code), Storage, Edge Functions (Deno/TypeScript), `pg_cron` + `pg_net`
- **Push:** Firebase Cloud Messaging only (web push for the PWA, FCM for Android). No other Firebase services except App Distribution.
- **AI:** Gemini API, called **only** from Edge Functions, model from the `GEMINI_MODEL` secret, structured JSON output. Added 27 Oct 2026 (owner): **Groq** (GPT-OSS 120B / Qwen, Edge Functions only, `GROQ_API_KEY`) for fast text – insights, weekly summaries – via `_shared/ai.ts` with Gemini as backup. Changed 5 Nov 2026 (owner): the AI coach (head coach, chat and notes) runs on **Gemini** on the server, not Groq or Claude. Photos, voice and meal estimates stay on Gemini.
- **Hosting:** Vercel (Hobby). **Errors:** Sentry (optional). **CI/ops:** GitHub Actions.

## Non-negotiable rules
1. **Security:** RLS on every table, enabled in the same migration that creates the table. Never expose the Supabase secret/service-role key, Gemini key, YouTube key or Firebase service account to the frontend. Frontend uses only the publishable key.
2. **Secrets:** never commit `.env*`, `google-services.json`, keystores or service-account files. Keep `.gitignore` up to date. Provide `.env.example` with variable names only.
3. **Database changes only through migrations** in `supabase/migrations/` (`npx supabase migration new <name>`). Never edit the dev database by hand except the documented admin bootstrap.
4. **Free tier discipline:** compress images on the device before upload (max 1280px longest side, JPEG ~0.7, target ≤ 150 KB). Meal photos are deleted after 7 days by a scheduled job. No paid services.
5. **Mobile-first UI**, tested at 375px width. Large tap targets. Works in the iPhone home-screen PWA and the Android APK.
6. **Login is email OTP (6-digit code)**, never magic links, with `shouldCreateUser: false`. Only admins create users. Exception (owner, 8 Nov 2026): the admin may send a **one-time setup code** on WhatsApp (`admin-users` `setup_link` → `setup-login`; hashed, single use, 7 days) – the person types a code, never gets an email link.
7. **AI output is an estimate:** always shown as "Estimated", always editable by the client before saving. No medical advice anywhere in prompts or UI.
8. **Small, working steps:** build one milestone at a time, commit after each working step with clear messages, push at the end of each milestone.
9. **Verify before claiming done:** run `npm run build` and `npm run lint` with no errors, run the RLS checks for any new tables, and give the owner a short phone test checklist.
10. **Time zone:** store timestamps in UTC; display and schedule in each user's `timezone` (default `Asia/Kolkata`).

## Conventions
- Folders: `src/features/<feature>/` (components, hooks, api), `src/components/` (shared UI), `src/lib/` (supabase client, firebase, utils), `supabase/functions/<name>/`, `supabase/migrations/`.
- Generate DB types with `npx supabase gen types typescript --linked > src/lib/database.types.ts` after each migration and use them.
- Data access through TanStack Query hooks in each feature's `api.ts`.
- Edge Functions: validate input (zod), verify the caller's JWT and role, return JSON `{ data } | { error }`, log errors without secrets.
- Units: kg, cm, kcal, grams, ml. Indian English copy, simple and friendly.

## Useful commands
- `npm run dev` – local app at http://localhost:5173
- `npx supabase db push` – apply migrations to the linked project
- `npx supabase functions deploy <name>` – deploy a function
- `npx supabase gen types typescript --linked > src/lib/database.types.ts`
- `npx cap sync android` – copy the web build into the Android project

---

# Part 2 – Build Plan

Work milestone by milestone (section 9). Update the **Status** table at the end after each milestone.

---

## 1. Users and roles

| Role | Who | Can do |
|---|---|---|
| `admin` | Bharath (owner) | Create, edit, deactivate and delete users; set roles; map each client to a trainer; view everything |
| `trainer` | Personal trainer(s) | Manage only the clients mapped to them: plans, targets, sessions, recipe playlists, chat, weekly summaries |
| `client` | ~20 friends | Their own data only: food, workouts, activity, measurements, sessions, chat with their trainer |

Rules:
- One role per account. If Bharath also wants to act as a trainer, he creates a separate trainer account.
- Each client belongs to **exactly one** trainer at a time (reassignable by admin). A trainer can have many clients.
- Sign-up is disabled. Users exist only when the admin creates them.
- A deactivated user cannot log in; their data is kept.

---

## 2. Architecture

```
React + Ionic PWA (Vercel)  ──┐
Android APK (Capacitor)      ─┴─► Supabase
                                   ├── Auth (email OTP)
                                   ├── Postgres + RLS
                                   ├── Storage (private buckets)
                                   ├── Edge Functions ──► Gemini API
                                   │                  ──► Firebase Cloud Messaging (push)
                                   │                  ──► YouTube Data API
                                   │                  ──► Google Calendar API (Meet)
                                   └── pg_cron + pg_net (scheduled jobs → Edge Functions)
iPhone Shortcuts app ──► Edge Function `health-sync` (Apple Health data, nightly)
Android Health Connect ──► app ──► Supabase (on app open + daily)
GitHub Actions ──► daily keep-alive ping, weekly database backup
```

---

## 3. Project structure

```
fitcoach-app/
├── CLAUDE.md
├── .env.example
├── index.html
├── vite.config.ts            (vite-plugin-pwa configured)
├── capacitor.config.ts       (appId com.fitcoach.app, appName FitCoach)
├── public/                   (icons, manifest assets, firebase-messaging-sw.js)
├── src/
│   ├── main.tsx, App.tsx     (router, role-based layouts)
│   ├── lib/                  (supabase.ts, firebase.ts, database.types.ts, image.ts, dates.ts, offlineQueue.ts)
│   ├── components/           (shared UI)
│   └── features/
│       ├── auth/             (login, OTP, session, role guard)
│       ├── admin/            (users, create user, assignments)
│       ├── onboarding/       (consent, profile quiz, permissions, iPhone install + Shortcut setup)
│       ├── today/
│       ├── food/
│       ├── workouts/
│       ├── activity/
│       ├── healthyFood/
│       ├── progress/
│       ├── sessions/
│       ├── chat/
│       ├── notifications/
│       └── trainer/          (dashboard, client detail, plans, weekly summaries)
├── android/                  (generated by Capacitor in Milestone 4)
├── supabase/
│   ├── config.toml
│   ├── migrations/
│   └── functions/
│       ├── _shared/          (cors, auth helpers, gemini client, fcm client)
│       ├── admin-users/
│       ├── analyze-meal/
│       ├── health-sync/
│       ├── send-push/
│       ├── cron-meal-reminders/
│       ├── cron-photo-cleanup/
│       ├── cron-weekly-summary/
│       ├── youtube-playlist/
│       └── calendar-session/
└── .github/workflows/        (keepalive.yml, backup.yml)
```

---

## 4. Data model (Postgres, schema `public`)

All tables: `id uuid primary key default gen_random_uuid()` unless stated, `created_at timestamptz default now()`. RLS enabled on every table.

### Identity and mapping
**profiles** – one row per auth user, created automatically by a trigger on `auth.users` insert.
- `id uuid pk references auth.users on delete cascade`
- `email text unique not null`, `full_name text`, `phone text`
- `role text not null default 'client' check (role in ('admin','trainer','client'))`
- `is_active boolean not null default true`
- `timezone text not null default 'Asia/Kolkata'`
- Client profile fields: `date_of_birth date`, `sex text`, `height_cm numeric`, `goal text`, `diet_preference text check in ('veg','egg','non_veg','vegan')`, `injuries text`
- `consent_at timestamptz`, `onboarded_at timestamptz`
- `health_sync_token_hash text` (sha-256 of the iPhone Shortcut token)

**trainer_clients** – the mapping.
- `client_id uuid primary key references profiles(id) on delete cascade` (one trainer per client)
- `trainer_id uuid not null references profiles(id)`
- `assigned_at timestamptz default now()`, `assigned_by uuid references profiles(id)`
- Check (via trigger): `client_id` has role `client`, `trainer_id` has role `trainer`.

### Coaching
**targets** – `client_id`, `calories int`, `protein_g int`, `carbs_g int`, `fat_g int`, `effective_from date`, `set_by uuid`. Latest row by `effective_from` applies.

**exercises** – `trainer_id uuid null` (null = shared library), `name`, `muscle_group`, `equipment`, `demo_url`, `cues text`.

**workout_plans** – `trainer_id`, `name`, `description`.
**plan_days** – `plan_id`, `day_index int`, `title`.
**plan_exercises** – `plan_day_id`, `exercise_id`, `sort_order`, `sets int`, `reps text` (e.g. "8-10"), `rest_seconds int`, `notes`.
**plan_assignments** – `plan_id`, `client_id`, `start_date`, `is_active boolean`.

**workout_logs** – `client_id`, `performed_on date`, `plan_day_id null`, `exercise_id`, `set_number int`, `reps int`, `weight_kg numeric`, `duration_min numeric null`.

### Nutrition and activity
**meal_logs** – `client_id`, `eaten_at timestamptz`, `meal_type text check in ('breakfast','lunch','snack','dinner')`, `source text check in ('photo','text','manual')`, `photo_path text null`, `photo_deleted boolean default false`, `input_text text`, `items jsonb` (array of `{name, portion, calories, protein_g, carbs_g, fat_g, confidence}`), `total_calories int`, `protein_g`, `carbs_g`, `fat_g` numeric, `edited boolean default false`.

**ai_usage** – `user_id`, `used_on date`, `feature text`, `count int`; unique (`user_id`,`used_on`,`feature`). Used for daily caps.

**activity_daily** – primary key (`client_id`, `activity_date`); `active_calories int`, `resting_calories int null`, `steps int`, `sleep_minutes int`, `source text check in ('health_connect','apple_shortcut','manual','estimated')`, `updated_at`.

**habits_daily** – primary key (`client_id`, `habit_date`); `water_ml int`.

**measurements** – `client_id`, `measured_on date`, `weight_kg`, `waist_cm`, `notes`, `photo_paths text[]`.

### Sessions, content, communication
**sessions** – `trainer_id`, `title`, `starts_at timestamptz`, `duration_min int`, `type text check in ('in_person','online')`, `meet_url text`, `calendar_event_id text`, `notes`.
**session_attendees** – primary key (`session_id`, `client_id`); `status text check in ('invited','present','missed') default 'invited'`.

**recipe_playlists** – `trainer_id`, `category text`, `title`, `youtube_playlist_id`, `sort_order`.
**youtube_cache** – `playlist_id text pk`, `payload jsonb`, `fetched_at` (refresh at most every 24 h to save quota).

**messages** – `trainer_id`, `client_id`, `sender_id`, `body`, `read_at`.

**reminder_settings** – `client_id pk`, `enabled boolean default true`, `breakfast_time time default '08:30'`, `lunch_time '13:30'`, `snack_time '17:00'`, `dinner_time '20:30'`, `workout_reminder_time time null`.
**push_tokens** – `user_id`, `token text unique`, `platform text check in ('web','android')`, `last_seen_at`.
**notification_log** – `user_id`, `kind text`, `ref_date date`, `sent_at`; unique (`user_id`,`kind`,`ref_date`) to avoid duplicate reminders.

**weekly_summaries** – `client_id`, `week_start date`, `stats jsonb`, `summary_text`, `status text check in ('draft','shared') default 'draft'`; unique (`client_id`,`week_start`).

**integration_tokens** – `owner_id`, `provider text` ('google_calendar'), `refresh_token_encrypted text`, `scope`, `updated_at`. RLS: no client access at all; read only by Edge Functions with the service role.

### Helper functions (SQL, `security definer`, `set search_path = public`)
- `app_role()` → role of `auth.uid()` (null if inactive)
- `is_admin()` → `app_role() = 'admin'`
- `is_trainer_of(client uuid)` → exists row in `trainer_clients` with `trainer_id = auth.uid()` and `client_id = client`
- `my_trainer()` → trainer id of the current client

### RLS policy pattern
| Table type | Client | Trainer | Admin |
|---|---|---|---|
| `profiles` | Select/update own row (cannot change `role`, `is_active`, `email` – enforce with a trigger or column grants) | Select profiles of mapped clients; update their own row | All |
| `trainer_clients` | Select own row | Select rows where they are trainer | All |
| Client-owned data (`meal_logs`, `workout_logs`, `activity_daily`, `habits_daily`, `measurements`, `reminder_settings`, `push_tokens` own) | Full CRUD on own rows | Select for mapped clients | All |
| `targets`, `plan_assignments`, `weekly_summaries` | Select own (`weekly_summaries` only when `shared`) | Full CRUD for mapped clients | All |
| Trainer-owned (`workout_plans`, `plan_days`, `plan_exercises`, `exercises`, `sessions`, `recipe_playlists`) | Select when assigned / invited / owned by `my_trainer()`; shared exercises readable by all | Full CRUD on own | All |
| `session_attendees` | Select own | CRUD for own sessions | All |
| `messages` | Select/insert where `client_id = auth.uid()` | Select/insert for mapped clients | Select |
| `ai_usage`, `notification_log`, `youtube_cache`, `integration_tokens` | None (service role only) | None | Select (except tokens) |

### Storage (private buckets)
- `meal-photos/{client_id}/{yyyy-mm-dd}/{uuid}.jpg` – owner read/write, mapped trainer read, admin read. Deleted after 7 days.
- `progress-photos/{client_id}/{uuid}.jpg` – same access. Kept (small volume).
- `exercise-media/{trainer_id}/...` – trainer write, authenticated read.
Use signed URLs (1 hour) to display images.

### RLS tests
Create `supabase/tests/rls_checks.sql` (or a small script) that, using test users, confirms: client A cannot read client B's rows; trainer X cannot read clients of trainer Y; client cannot change own role; deactivated user gets no rows. Run after every migration that adds tables.

---

## 5. Edge Functions

All functions: CORS for the app origin(s), zod input validation, JWT check, role check, JSON responses, no secrets in logs.

| Function | Caller | What it does |
|---|---|---|
| `admin-users` | Admin only | Actions: `create` (email, full_name, phone, role, trainer_id for clients) → `auth.admin.createUser({ email, email_confirm: true })`, update profile, insert mapping; `update` (name, phone, role); `assign` (client → trainer, reassign); `deactivate` / `reactivate` (set `is_active`, ban/unban in Auth); `delete` (only users with no data, else deactivate). Optionally emails a welcome note with the app link. Writes nothing to the frontend that includes secrets. |
| `analyze-meal` | Client | Input `{ photo_path? , text?, meal_type }`. Checks daily cap (15 per client per day via `ai_usage`). Downloads the photo with the service role (must belong to caller), calls Gemini with the prompt in section 6 and a JSON response schema, validates output with zod, optionally cross-checks against a small built-in table of common Indian foods, returns items. Does **not** save the meal – the client confirms first. |
| `health-sync` | iPhone Shortcut | Header `X-Sync-Token`. Hash and match `profiles.health_sync_token_hash`. Body `{ date, active_calories, resting_calories?, steps?, sleep_minutes? }` (allow last 7 days). Upsert `activity_daily` with `source = 'apple_shortcut'`. Rate limit 20 calls per day per user. |
| `send-push` | Other functions (service role) | Sends to all `push_tokens` of given user ids through FCM HTTP v1 using `FIREBASE_SERVICE_ACCOUNT_JSON`. Removes invalid tokens. |
| `cron-meal-reminders` | pg_cron every 15 min | For clients with reminders enabled, converts now to their timezone; if a meal time just passed (within the 15-min window) and that meal isn't logged today and `notification_log` has no entry, sends "Time to log your lunch 🍛" and logs it. Also session reminders 15 min before `starts_at`. |
| `cron-photo-cleanup` | pg_cron daily (23:00 IST, weekly until 5 Nov 2026) | Deletes `meal-photos` objects older than 7 days through the Storage API, sets `photo_deleted = true` and `photo_path = null`. |
| `cron-weekly-summary` | pg_cron Monday 06:00 IST | Per client: compute stats for the past week (workouts done vs planned, avg intake vs target, avg burn, net balance, weight change, days without logs), ask Gemini for a 4–6 line plain summary for the trainer, upsert `weekly_summaries` as `draft`. |
| `youtube-playlist` | Client/trainer | Returns playlist videos (title, thumbnail, videoId) from `youtube_cache`, refreshing from YouTube Data API if older than 24 h. |
| `calendar-session` | Trainer | Milestone 7. Creates/updates/cancels a Google Calendar event with a Meet link using the admin's connected Workspace account (`conferenceData.createRequest`), invites trainer and attendees, stores `meet_url` and `calendar_event_id`. Includes the OAuth connect/callback endpoints. |

Schedule jobs with `pg_cron` + `pg_net` calling the function URLs, with the service key stored in Supabase Vault (never in the migration file). Document the schedule SQL in a migration that reads the key from Vault.

---

## 6. AI prompts (Gemini, called from Edge Functions only)

### Meal analysis
System instruction:
> You are a nutrition estimation assistant for an Indian fitness coaching app. Identify each distinct food item in the meal photo or description. Estimate a realistic portion size for each and its calories, protein, carbohydrates and fat. Recognise Indian dishes accurately (for example idli, dosa, sambar, chapati, rajma chawal, paneer dishes, biryani, poha, upma) and account for typical home-style oil or ghee use. If the input is not food, return an empty items array. Never give medical or diet advice. Return only JSON matching the schema.

User content: the image (or text) plus `Diet preference: <veg|egg|non_veg|vegan>. Meal type: <lunch>.`

Response schema:
```json
{
  "items": [{ "name": "string", "portion": "string", "calories": 0, "protein_g": 0, "carbs_g": 0, "fat_g": 0, "confidence": "high|medium|low" }],
  "follow_up_question": "string or null",
  "total_calories": 0
}
```
`follow_up_question` is used when an important detail is unclear (for example "How many chapatis?"). The app shows it with quick-answer buttons and re-runs or adjusts.

### Weekly summary
> Write a short, encouraging, factual summary for a personal trainer about one client's past week, using only the numbers provided. 4–6 lines. Mention consistency, nutrition vs target, activity, and one thing to focus on next week. Do not give medical advice or diagnose. If intake is far below target or falling sharply, add a neutral note for the trainer to check in.

---

## 7. Screens

### Shared
- **Login:** email → "Send code" → 6-digit code entry. Clear error if the account doesn't exist or is deactivated ("Ask your trainer/admin for access").
- After login, route by role: admin → `/admin`, trainer → `/trainer`, client → `/today` (or `/onboarding` if `onboarded_at` is null).

### Admin console (`/admin`) – Milestone 0
- **Users list:** search, filter by role and status; columns name, email, role, trainer (for clients), status, created.
- **Create user:** full name, email, phone, role; if role = client, pick trainer (required). Shows success with "Share login instructions" (copyable text with the app link, Android APK link, iPhone install steps).
- **User detail / edit:** change name, phone, role (warn when changing a trainer who has clients), reassign trainer, deactivate/reactivate, delete (only if no data).
- **Assignments view:** each trainer with their clients; move a client to another trainer.
- Admin can also open any trainer or client view read-only (nice to have).

### Client (bottom tabs)
1. **Today:** calories in vs target ring, burn (active + resting estimate), net balance, today's workout card, next session with **Join** button (opens `meet_url`), water tracker, reminders due.
2. **Log food:** camera / gallery / type it; AI result card with editable items and portions (stepper ×0.5, ×1, ×1.5, ×2 and free edit), follow-up question chips, confirm → saved. Meal history by day.
3. **Workouts:** assigned plan, today's day, exercise detail (demo video, cues), set logger (reps, kg), history and personal bests.
4. **Healthy food:** trainer's playlists by category, in-app YouTube embed, save favourites.
5. **Me:** progress charts (weight, intake, burn, workouts per week), measurements + progress photos, reminder settings, health sync status and setup, chat with trainer, privacy & data (export request, delete account request), log out.

### Onboarding (client, first login)
1. Welcome
2. **Consent** (must accept): what is collected (profile, food photos, food and workout logs, activity from phone, measurements), who can see it (your trainer and the admin), photos analysed by Google's Gemini AI and may be used by Google to improve its services (free tier) – photograph only your food, meal photos deleted after 7 days, you can ask for your data to be deleted any time. Health disclaimer: consult a doctor before starting a new programme; calories are estimates.
3. Profile quiz (DOB, sex, height, weight, goal, diet preference, injuries)
4. Notifications permission (on iPhone: first show "Add to Home Screen" steps if not installed as PWA – detect `display-mode: standalone`)
5. Activity sync: Android → Health Connect permission; iPhone → Shortcut setup page (Milestone 4)

### Trainer (bottom tabs)
1. **Dashboard:** client cards with flags – no food log in 2 days, missed planned workouts, intake < 70% or > 120% of target (3-day avg), weekly summary ready.
2. **Clients:** list → client detail tabs: Overview, Food log (with photos while available), Workouts, Activity, Measurements, Targets (edit), Plan (assign), Summary (edit & share), Notes.
3. **Plans:** plan builder (days → exercises with sets/reps/rest), exercise library (add own with demo URL), assign to clients.
4. **Sessions:** calendar list, create session (in person / online, pick clients), Join button for online, mark attendance after.
5. **More:** recipe playlists (add YouTube playlist link + category), chat inbox, profile.

---

## 8. Platform specifics

### iPhone (PWA)
- Manifest: name, short_name, icons (192, 512, maskable), `display: standalone`, theme colour.
- Web push via Firebase JS SDK messaging + `public/firebase-messaging-sw.js` (iOS 16.4+, only after Add to Home Screen; permission requested from a button tap).
- **Apple Health via Shortcuts:** Me → Health sync → "Set up iPhone sync": generate a random token (show once, store hash), show the endpoint URL and token with copy buttons, link to the shared Shortcut, and step-by-step instructions with screenshots placeholders:
  1. Install the "FitCoach Sync" shortcut (owner creates it once in the Shortcuts app and shares the iCloud link; document how to build it in `docs/iphone-shortcut.md`: Find Health Samples – Active Energy (today, sum), Resting Energy, Steps, Sleep → Get Contents of URL, POST JSON to the endpoint with header `X-Sync-Token`).
  2. Create a Personal Automation: Time of Day 22:00 daily (and 07:00 for the previous day as backup), Run Immediately.
- Manual entry fallback: "Enter today's active calories" card when no sync for the day.

### Android (Capacitor APK)
- `appId: com.fitcoach.app`. `google-services.json` placed in `android/app/` (git-ignored).
- Health Connect: choose a maintained Capacitor Health Connect plugin (check npm activity and Android 14+ support; explain the choice). Read active calories burned, total calories burned, steps, sleep for the last 7 days on app open and once a day; upsert `activity_daily` with `source = 'health_connect'`. Handle "Health Connect not installed" with a Play Store link.
- Notifications: `@capacitor/push-notifications` (FCM) + `@capacitor/local-notifications` for meal reminders scheduled on device (keep server reminders for iPhone only, or dedupe via `notification_log`).
- Onboarding step asking users to set battery usage to Unrestricted (Xiaomi/Oppo/Vivo/Realme/OnePlus).
- Signed release APK; distribute through Firebase App Distribution. Document the build and upload steps in `docs/android-release.md`.

### Offline
- `offlineQueue.ts`: if a meal/workout/water save fails due to no network, store it in IndexedDB and retry on reconnect; show a "Saved offline – will sync" badge. Photo analysis needs a network; offer text/manual entry offline.

---

## 9. Milestones

Each milestone ends with: `npm run build` + `npm run lint` clean, migrations pushed to dev, functions deployed, RLS checks passing (when tables change), a commit + push, a phone test checklist for the owner, and the Status section updated.

### Milestone 0 – Foundation + Admin console
- Scaffold Vite + React + TS + Ionic + Router + TanStack Query + PWA plugin; ESLint/Prettier; `.env.example`; `.gitignore`; `vercel.json` with an SPA rewrite so deep links work.
- Supabase: `supabase init`, link dev project, migrations for `profiles` (+ trigger from `auth.users`), `trainer_clients`, helper functions, RLS; role/is_active protection trigger.
- Auth: email OTP login, session persistence, role-based routing and guards, deactivated-user handling.
- `admin-users` Edge Function and the full Admin console (section 7).
- Placeholder home screens for trainer and client.
- Deploy: push to GitHub; guide the owner to connect the GitHub repo to Vercel, add the VITE_ environment variables, and add the Vercel URL to Supabase Auth URL settings.
- **Done when:** owner (admin) logs in with a code, creates 1 trainer and 2 clients, maps them, each logs in and lands on the right home; RLS checks prove isolation; works on Vercel URL on a phone.

### Milestone 1 – Onboarding, profiles, targets
- Client onboarding flow with consent (blocks app until accepted), profile quiz.
- Trainer: client list (only mapped clients), client detail Overview, set targets.
- **Done when:** a new client completes onboarding; trainer sees them and sets targets; client sees targets on Today.

### Milestone 2 – Workouts
- Exercise library (seed ~40 common gym and home exercises with cues; demo URLs optional), plan builder, assignment, client workout view and set logging, history and personal bests.
- **Done when:** trainer builds and assigns a 3-day plan; client logs a session; trainer sees it.

### Milestone 3 – Food logging with AI
- Image compression, upload to `meal-photos`, `analyze-meal` function with Gemini, result card with edit + follow-up, save meal, daily totals vs target, meal history; text logging; manual entry; daily AI cap.
- `cron-photo-cleanup` scheduled weekly.
- **Done when:** owner logs 5 real meals by photo and 2 by text on a phone; totals update; trainer sees the log; cleanup job tested on dev with a short interval then set to weekly.

### Milestone 4 – Activity (calories burnt) + Android app
- Capacitor Android project, Health Connect integration, manual entry fallback, estimated burn from logged workouts when no device data (MET × kg × hours, labelled "Estimated").
- `health-sync` function + iPhone Shortcut setup page + `docs/iphone-shortcut.md`.
- Net balance on Today and in trainer view.
- `docs/android-release.md`; first signed APK uploaded to Firebase App Distribution.
- **Done when:** one Android phone shows burn from Health Connect; one iPhone shows burn after running the Shortcut manually.

### Milestone 5 – Notifications
- FCM web push (PWA) and Android push; token registration; reminder settings; `send-push`, `cron-meal-reminders` (+ session reminders); "Send test notification" button in Me.
- **Done when:** test notification arrives on Android (APK) and iPhone (home-screen PWA); a meal reminder fires at the set time only if the meal isn't logged.

### Milestone 6 – Offline + PWA polish
- Offline queue, install guidance for iPhone, app icons/splash, loading and empty states, error boundaries, Sentry (if DSN provided).
- **Done when:** a meal logged in airplane mode syncs after reconnecting; Lighthouse PWA checks pass.

### Milestone 7 – Sessions (Google Calendar + Meet)
- Guide the owner to create an **Internal** OAuth consent screen and OAuth client in the Workspace Google Cloud project with the Calendar events scope; admin connects once in the Admin console; tokens stored encrypted in `integration_tokens`.
- `calendar-session` function; trainer creates sessions; clients see Join; attendance marking; session reminders.
- **Done when:** trainer schedules an online session; clients get the calendar invite and see Join in the app; attendance is saved.

### Milestone 8 – Healthy food videos
- Trainer adds playlists by category; `youtube-playlist` with 24 h cache; client browsing, in-app player, favourites.
- **Done when:** client watches a recipe video from a trainer-curated playlist inside the app.

### Milestone 9 – Trainer dashboard + weekly AI summary
- Dashboard flags; `cron-weekly-summary`; trainer edits and shares; client sees shared summary.
- **Done when:** running the job on dev produces summaries for test clients; trainer shares one.

### Milestone 10 – Progress, habits, chat
- Measurements, progress photos (private), charts, water tracking, trainer–client chat (Supabase Realtime) with push on new message.
- **Done when:** client adds weight and a progress photo; charts render; chat works both ways with a push notification.

### Milestone 11 – Operations and go-live
- `.github/workflows/keepalive.yml`: daily request to the Supabase REST API (prevents free-tier pause).
- `.github/workflows/backup.yml`: weekly `pg_dump` using `SUPABASE_DB_URL`, uploaded as a workflow artifact (90-day retention); document restore steps in `docs/backup-restore.md`.
- Prod project setup (second Supabase project with the same Auth settings, migrations, functions, secrets, Vercel production env vars, admin bootstrap); data export for a client (JSON) for privacy requests.
- **Done when:** both workflows run green; go-live checklist complete.

---

## 10. Out of scope
Group challenges and leaderboards, payments, public app store listings, Apple Watch app, video form-check.

---

## 11. Status
Update after each milestone: date, what was built, anything deferred, open issues.

| Milestone | Status | Date | Notes |
|---|---|---|---|
| 0 Foundation + Admin | Done (owner phone test passed) | 17 Oct 2026 | Dev: Supabase `fitcoach-dev` (updctclaxbawgtrhtdor, Seoul – `ap-northeast-2`), Vercel `samhithe/fitcoach` → https://fitcoach-ten-nu.vercel.app. Admin: nidhi@samhithe.in (see docs/admin-bootstrap.md). Login codes sent via Gmail SMTP from nidhi@samhithe.in. RLS checks `npm run db:test`; function checks `scripts/test-admin-users.ps1`. Open: Vercel ↔ GitHub auto-deploy not connected yet (deploys via `npx vercel --prod`); Android APK link in login instructions comes in M4. Clients can also read their own trainer's profile (for name/chat). |
| 1 Onboarding, targets | Done (owner phone test passed) | 17 Oct 2026 | Client onboarding (welcome → consent, recorded with `consent_version` → profile quiz); client tabs Today (targets card) and Me (details, edit); trainer tabs Clients (flags: onboarding not finished, no targets) and Me; client detail Overview + Targets (Mifflin-St Jeor "Estimated" starting point with activity level, 4/4/9 macro check, history, delete). `measurements` table created now for the onboarding weight (screens in M10). Notification and activity-sync onboarding steps come in M5/M4. Routing note: no `/` or `*` route inside IonRouterOutlet (Ionic reuses that view and taps bounce) – `RootRedirect` outside the outlet handles them. |
| 2 Workouts | Done (owner phone test passed) | 17 Oct 2026 | Tables per brief + `exercises.log_type` (weights / bodyweight / timed) and `is_archived`; one active plan per client (unique index + trigger ends the previous one); plan days rotate (next = day after the last logged; same day if logged today). 46 shared starter exercises with cues, no demo links (trainers add their own). Admin edits the shared library at /admin/exercises; trainers add/edit only their own. Trainer: Plans tab (builder, reorder, duplicate, assign), client detail Workouts tab. Client: Workouts tab, set logging with last-time guide and rest timer, history and personal bests, Today card. Gotcha: SELECT policies must not depend on a lookup of the same row (INSERT … RETURNING fails) – see the fix_workout_plans_select migration. |
| 3 Food + AI | Done (owner phone test passed) | 17 Oct 2026 | `meal_logs` (+ `eaten_on` local date), `ai_usage` (service role only, `bump_ai_usage`), private `meal-photos` bucket with folder-based RLS. `analyze-meal` (Gemini `generateContent`, JSON schema, zod-checked; model from `GEMINI_MODEL` = gemini-3.8-flash; key owned by nidhi@samhithe.in, free tier); cap 15/day + 15 follow-ups/day, failed calls not counted. Client Food tab (photo/type/manual, ×0.5–×2 stepper, follow-up chips, edit/delete), Today calorie ring + macro bars, trainer client Food tab with photos (1 h signed URLs). Photos compressed on device (test: 167 KB → 25 KB JPEG). `cron-photo-cleanup` weekly Sun 23:00 IST via pg_cron + pg_net + Vault (`docs/scheduled-jobs.md`); tested with a 0-day cutoff. Indian-food cross-check table skipped for now. `scripts/set-gemini-key.ps1` saves the key (run with `powershell -ExecutionPolicy Bypass -File`). |
| 4 Activity + Android | Done (owner tested: Android shows Health Connect burn; iPhone Shortcut sync works) | 17 Oct 2026 | `activity_daily` + `health-sync` (iPhone Shortcut, SHA-256 token, 7 days, 20/day). Burn card (Today + trainer Food tab): device/manual data, else MET×kg×time workout estimate and BMR resting estimate (labelled Estimated), net balance, steps, sleep, manual entry. Android: Capacitor 8 (`android/`, com.fitcoach.app, minSdk 26) with `@capgo/capacitor-health` – read-only active/total calories, steps, sleep (other plugin permissions removed); syncs 7 days on open/resume. **No Android Studio:** APK built and signed by GitHub Actions (`.github/workflows/android.yml`, run with `gh workflow run android.yml`); key in `%USERPROFILE%\FitCoach-keys` + GitHub Secrets (`scripts/create-android-keystore.ps1`). First signed APK 0.1.0.2 on 17 Oct. Firebase App Distribution not set up yet (optional CI upload ready). Onboarding steps for Health Connect / iPhone sync replaced by a prompt on the Burn card + Me → Health sync. `IPHONE_SHORTCUT_URL` in `src/config.ts` to fill once the Shortcut is shared. Gotchas: PowerShell 5 scripts must be ASCII-only; Groovy `versionCode (x).toInteger()` parses as a call – use `=`. |
| 5 Notifications | Done (owner phone test passed: test push on Android APK + iPhone PWA, meal reminder) | 18 Oct 2026 | Firebase project fitcoach-be9f6 (nidhi@samhithe.in; org policy override for SA key, see docs/push-notifications.md). `push_tokens` (+ `claim_push_token`), `reminder_settings` (defaults breakfast/lunch/dinner on, snack off, workout off), `notification_log`. `send-push` (test for caller; internal with cron secret) and `cron-meal-reminders` every 15 min (only if the meal/workout isn't logged; tested: fires once, skips logged meals, no duplicates). Server reminders for Android too (no local notifications). Web push via our own service worker (`src/sw.ts`, injectManifest) instead of firebase-messaging-sw.js. Me → Notifications: enable, test, reminder times, iPhone install steps, Android battery tips. Session reminders deferred to M7. APK 0.1.0.5 has push (google-services.json from GitHub secret). Gotcha: set GitHub secrets with `--body`, not a PowerShell 5 pipe. **Never pipe values into CLIs from PowerShell 5** – it prepended a BOM to the Vercel `VITE_*` values (broke the web app's Supabase URL/key on Safari, "TypeError"); use `vercel env add NAME env --type config --value …`. Web app now calls Supabase via `/sb` (Vercel rewrite, `VITE_SUPABASE_USE_PROXY=true` on Vercel only); Android/dev call Supabase directly. |
| 5b Owner extras | Done (owner phone test passed) | 18 Oct 2026 | Agreed 18 Oct (before M6). **Self workouts:** `self_workouts` / `self_workout_exercises` (owner CRUD, trainer/admin read, library exercises only, max 10); `workout_logs.source` ('plan'/'self') + `self_workout_id`; Workouts → My workouts, builder, Quick log; "Self" tag in history and trainer view; self logs don't move the plan. **Trainer reminders:** client detail → Reminders tab: meal/workout times + "Client can change these" lock (`reminder_settings.meal_times_locked`), own reminders in `custom_reminders` (cardio/session/food/other, weekdays, per-reminder "Client can mute this", max 20); client sees "From your trainer" in Me → Notifications; locked reminders arrive even when the client pauses reminders; `has_push_device()` warns the trainer. **Trainer My fitness:** new trainer tab reusing Today/Food/Workouts for the trainer's own data (setup via onboarding, own targets at /trainer/my-targets, follow own plan, Health sync, own meal reminders); RLS "own rows" widened with `tracks_self()` (client or trainer) – trainer data visible only to them and admins. This relaxes "one role per account" for self-tracking only. |
| 6 Offline + polish | Done (owner phone test passed: airplane-mode meal + set synced) | 18 Oct 2026 | Offline queue `src/lib/offlineQueue.ts` (IndexedDB via idb-keyval): new meals, workout sets and manual burn entries saved with their own id when the network fails, sent on reconnect / resume / every minute / refresh; "Saved offline – will sync" badges; refused items shown in a strip with Discard. Mutations use `networkMode: 'always'` (otherwise TanStack pauses them offline). Last data kept on the phone with TanStack persist (7 days, signed photo URLs excluded, cleared on log out). Refresh button + sync/offline strip on every screen header (`components/RefreshButton.tsx`). Log food offline → manual entry hint. iPhone Safari "Add to Home Screen" card on Today (dismissable). ErrorBoundary crash screen. ~~Screens load on demand~~ – reverted 18 Oct: **never swap a route's IonPage for another after navigating** (React.lazy/Suspense placeholders, guard loading/error screens, two alternative pages in one route): the new page keeps `ion-page-invisible` = blank screen (reproduced 19 Oct with a test page; first-loaded routes are fine). Fixes: AuthProvider keeps the last good profile while it refreshes; Today is one IonPage; `components/StuckPageRescue.tsx` un-hides a stuck top page 600 ms after DOM changes as a safety net. Also **never use React.lazy routes inside IonRouterOutlet** (Ionic animates the Suspense placeholder page in and the real page stays invisible = blank screen). Instead unused Ionic components are tree-shaken (`vite.config.ts` moduleSideEffects for `@ionic/core/components/ion-*.js`): 448 → 391 KB gzip; verified the same 54 Ionic elements are defined before/after. Lighthouse (live /login, mobile): Performance 70, Accessibility 94→fixed viewport zoom, Best Practices 100; PWA installable, SW precaches everything, app opens with the server down. Sentry skipped (optional). Lighthouse no longer has a PWA category. |
| 7 Sessions | Done (Google connected; owner phone test passed) | 18 Oct 2026 | **Changed from the brief (owner, 18 Oct):** each trainer connects their **own Google account** (personal Gmail) instead of one admin Workspace account; OAuth consent screen **External**, published unverified (warning screen, ≤100 users; "Testing" would expire tokens after 7 days); scope `calendar.events` + openid/email. `calendar-session` function: GET `/callback` (signed HMAC state, code exchange, refresh token AES-GCM-encrypted with `GOOGLE_TOKEN_KEY` in `integration_tokens`, then redirect to `/google-connected.html`); POST status / auth_url / disconnect / create / update / cancel. Tables `sessions`, `session_series` (daily/weekly on weekdays, ends after N ≤ 60 or on a date; one recurring Google event = one Meet link; each occurrence stores its Google instance id), `session_attendees` (trainer updates `status` only – column grant), `integration_tokens` (no API access; `my_google_connection()`). Writes only via the function. Time zone per session (IST default, trainer picks); clients see their own `profiles.timezone` (new setting on Me with "use my phone's"). Options: Google Meet automatic or paste own link; calendar invites on/off; in person with place. Edit one (incl. time) or this-and-later (title/place/notes/people); cancel one or this-and-later (Google series ended with UNTIL). Push: new/moved/cancelled sessions, 15-min reminder (attendees + trainer) in `cron-meal-reminders`. Trainer tab Sessions (connect card, upcoming/past, attendance); client Today "Next session" + Join, Me → My sessions. Setup: `docs/google-calendar.md`, `scripts/set-google-secrets.ps1`. Free Gmail Meet: 3+ people capped at 60 min. |
| 8 Healthy food videos | Skipped (owner, 18 Oct 2026) | | Not built for now. |
| 9 Dashboard + summary | Done (owner phone test passed) | 18 Oct 2026 | `trainer_dashboard()` (one RPC, client-local dates) → flags on the Clients tab: no food log in 2 days, no workout in 3+ days on a plan, 3-day intake <70% / >120% of target, missed last session, weekly summary ready; clients needing attention first. `weekly_summaries` (period_start/end, stats jsonb, text, draft/shared, edited; client sees shared only; trainer may update `summary_text` only – share/unshare via the function). `cron-weekly-summary`: pg_cron Mon 00:30 UTC (06:00 IST) drafts last Mon–Sun per onboarded client (skips existing), Gemini with the brief's prompt + plain fallback text, one push per trainer; trainer actions generate (last 7 days, ≤30/day), share (push to client), unshare. Trainer client page Summary tab; client Today "Your week in review" (8 days) + Me → Weekly summaries. |
| 10 Progress, habits, chat | Done without chat (owner phone test passed) | 18 Oct 2026 | **Chat deferred (owner, 18 Oct).** `habits_daily` (water; own CRUD, trainer read) + Today water card (+/− 250 ml glass, offline queue kind `water`); `targets.water_ml` (null = 2.5 L) set in the trainer Targets tab. Private `progress-photos` bucket (`{owner}/{uuid}.jpg`, 400 KB limit, kept); `check_progress_photos` trigger: ≤3 photos, own folder only, one photo entry per 7 days; photos compressed to ~100 KB (1080 px). Me → Progress (clients + trainers for themselves): plain-SVG charts (weight 6 months, calories eaten vs target 30 days, burnt 30 days, workout days/week 12 weeks), measurement history with photos (1 h signed URLs, tap to enlarge), add/delete. Trainer client page Progress tab (read-only). Weekly summary stats now include water. |
| Admin App health + UI polish | Built and browser-tested (admin, trainer, client) | 19 Oct 2026 | Admin → App health tab: `admin_app_health()` RPC (DB size vs 500 MB, storage per bucket vs 1 GB, largest tables, users, push devices, AI today/month/14 days, top users) + `admin-health` function (RAM/disk/CPU from Supabase's `/customer/v1/privileged/metrics`, service role server-side; CPU from two readings or load average). Gemini tokens recorded per feature in `ai_token_usage` via `record_ai_tokens` (from 19 Oct); `app_settings.ai_daily_request_limit` (admin-editable, default 250). UI: initials avatars, skeleton list loading, EmptyState component, date on Today, rounded cards; dark mode checked. Browser test (logged in, all three roles): no blank pages, no console errors, screens ready in 0.1–0.8 s. |
| Load test (10 users) | Done | 19 Oct 2026 | Temporary `test-users` function (x-test-secret = `TEST_USERS_SECRET`, local copy in git-ignored `.env.test.local`; only @fitcoach.test accounts marked app_metadata.test) + `scripts/load-test.mjs` (create / run / ai-burst / cleanup). 2 trainers + 8 clients at once, 786 requests, 0 errors on all normal calls (p50 ~0.24 s, p95 ~0.7 s), no crashes; browser screens stayed 0.04–0.5 s; RAM ~63%, CPU ~0%. **Gemini free tier for gemini-3.8-flash = 20 requests/day per project** (Google 429 detail) – far too low for ~20 clients; limit in App health set to 20. Server now retries a 429 once after ~2 s and reports the quota id. Gotcha: admin createUser applies app_metadata after the profile trigger – set the role on the profile explicitly. |
| AI backup models | Done (tested: main model out of quota → gemini-3.7-flash answered) | 19 Oct 2026 | Secret `GEMINI_FALLBACK_MODELS` = gemini-3.7-flash,gemini-3.6-flash,gemini-3.5-flash-lite,gemini-3.1-flash-lite after `GEMINI_MODEL` (gemini-3.8-flash). Free quotas (AI Studio → Rate limit, project gen-lang-client-0257555725): Flash models 5 RPM / 20 RPD each, Flash Lite 15 RPM / 500 RPD each → ~1,060/day. Daily-quota 429 → next model (skipped 30 min); per-minute 429 → wait ~2 s, retry once, then next model; unknown names skipped. Usage per model in `ai_token_usage.model`; App health lists the models with ✓/✗ from Google's model list. |
| 11 Ops + go-live | Built; backups and keep-awake running – go-live checklist pending | 19 Oct 2026 | **Current project = production** (owner, 19 Oct); no second project for now. `keepalive.yml` daily 03:17 UTC → `rpc/ping` (anon-callable, returns 'ok'). `backup.yml` Monday 00:00 IST: `scripts/backup-db.mjs` (all public tables + auth users via the service key, no DB password needed) + migrations + photos (`scripts/backup-photos.mjs`, service key) → **gpg AES256 with BACKUP_PASSPHRASE** (repo is PUBLIC, artifacts readable) → artifacts 90 / 35 days. Secrets SUPABASE_SERVICE_ROLE_KEY + BACKUP_PASSPHRASE set by Claude 19 Oct (passphrase in C:\Users\Bharath\FitCoach-keys\backup-passphrase.txt); first run decrypted and checked (27 tables, 17 accounts, 7 photos). Admin user page: *Export all their data* (JSON, client-side with admin RLS) and *Delete user and ALL their data* (`admin-users` action `purge`: photos removed, trainer's own exercises moved to the shared library hidden, typed DELETE confirmation; export tested on a test user, purge tested by the owner on a test user). Docs: `docs/backup-restore.md`, `docs/go-live.md`. |
| Accurate burn (watch-aware) | Done on iPhone (Shortcut v2); Android in APK 0.1.0.14 (22 Oct) | 21 Oct 2026 | No double counting, worked out automatically per hour: `activity_daily.worn_hours` (hours with heart-rate data = watch worn; iPhone Shortcut sends it to `health-sync`, Android reads Health Connect heart rate per hour – READ_HEART_RATE now kept, used only for this). `workout_logs.performed_at` (set end time), `machine_kcal` (optional "Machine kcal" on timed exercises), `logged_by` (stamped by trigger). `resolveBurn`: device active + logged workouts done while the watch was off (machine kcal, else MET estimate); walking/running never added on top of device data (phones count steps); unknown worn hours (old Shortcut) + resting energy = treat as worn all day; iPhone resting = watch resting + BMR for unworn hours. Trainer → client → Workouts → *Log a workout for them* (time in their own clock, counted on the client's local date; plan day or other exercises, source 'trainer'); "Logged by trainer" tag; each person deletes only what they logged (RLS). `health-sync` limit 40/day. Old sets' times backfilled from created_at. |
| iPhone sync v2 + last sync | Done (owner tested on iPhone with Apple Watch) | 21 Oct 2026 | Shortcut v2 (https://www.icloud.com/shortcuts/e1eb30a21bd14e10a5f6ec49b3b40b11, name must stay "FitCoach Sync"): Me → Health sync → Get Shortcut / **Connect** (new code) → **Finish in Shortcuts** (`shortcuts://run-shortcut?name=FitCoach%20Sync&input=text&text=<code>`; the Shortcut saves it to Shortcuts/fitcoach-code.txt, asks for it if missing) / automation steps 10 PM + 7 AM; **Sync now** there and on the calories card (iPhone). Each run sends today + yesterday with `worn_hours` (heart-rate hours). Server: empty/null = 0, all-empty day skipped (no zero overwrite). **Last synced** line (calories card, Health sync, trainer Overview; orange after 36 h). Build guide + pitfalls in `docs/iphone-shortcut.md` ("Find All Health Samples", not "Filter …"). Verified 21 Oct: 20 Oct 856 active / 2,049 resting / 7,852 steps, watch 13 h. |
| Meal time fix | Done (owner phone test passed) | 21 Oct 2026 | **Gotcha: don't use `<input type="time">` (IonInput type="time") on iPhone** – in the home-screen app its clock wheel sometimes won't open after the camera, and its changes don't always reach the app. Meal time is two IonSelects (hour, 5-minute steps); the date field is read from the input on Save. Meal / Date row and Time / Minutes row fit 375 px. |
| Stats + food ideas | Built and browser-tested (trainer + client); web deployed | 21 Oct 2026 | **Stats tab** (5th client tab; trainer: client page → Stats; trainer's own via Me → My stats): 7/30/90 days up to yesterday, computed in the app (`src/features/stats/model.ts`): avg kcal vs target, days on target ±10%, streak, avg net (watch-aware burn), weight change; eating patterns (usual meal times, late dinners after 9:30 pm, days without breakfast, kcal share and protein per meal, weekday vs weekend, most eaten, biggest sources); macros vs target, protein days, 30-day calendar, water; eaten/burnt charts, workout days, weekly volume, steps, watch days. **AI insights** (`coach-ai` action insights, 3–5 lines + focus, once per person per day in `stats_insights`, ~500 tokens). **Meal ideas** (owner: short, no recipes; trainer reviews then shares): trainer client page → Meal ideas → foods to avoid + note → Draft (AI 7 days × 4 meals: dish, portion, kcal, protein, ~1,700 tokens, ~10 s; app adds totals itself; days <90% protein or ±10% kcal flagged) → tap a meal to edit → Share (push) / Take back / Delete; one shared plan per client; client: Food → "Food ideas for your week" (/food/ideas). Limits 3 drafts/client/day, 30/trainer/day. Target shown to the trainer; if none, the Estimated target (Mifflin) is suggested and used. `profiles.foods_to_avoid` (client in Edit my details; trainer via `set_foods_to_avoid`). Measured 21 Oct: insights ~500 tokens / 4–6 s, plan short ~700 / medium ~1,700 / long (recipes) ~3,300 tokens / 11 s – each 1 request. Also: AI tries the next model after 20 s (40 s for long answers) – test round: 8 estimates at once all OK. |
| Android APK 0.1.0.14 | Released | 22 Oct 2026 | Health Connect readings fetched one by one (one refused type no longer fails the sync) and the real error is shown; "0 days synced" explains that an app must write to Health Connect (Motorola Edge 70 had none – Google Fit or a watch app needed). **Service worker is registered on the web only** (`injectRegister: false` + `registerSW` in main.tsx); the APK unregisters any old one – otherwise an updated APK can keep running the old cached screens. Me shows the app version (`components/AppVersion.tsx`). |
| Admin support tools | Built; server checks passed (admin screens need the owner to test) | 23 Oct 2026 | **Problem log** `app_errors` (kinds crash/js/api/sync/ai/server/report; app writes own rows via `lib/errorLog.ts` – ErrorBoundary, window errors, every failed TanStack query/mutation, Health Connect sync, analyze-meal; server rows from the shared handler for ≥500 / `ai_*` codes via `_shared/problems.ts`; max 50/person/day; pg_cron deletes non-report rows after 30 days). Admin → **Problems** tab (open/all, per person, Copy for Claude, Resolved). **Report a problem** (Me, crash screen, sync error) → `support` function: message + optional screenshot (`problem-shots` bucket) + recent errors/app info, push to admins, 10/day. Admin user page **Support** card: last login/opened, app version/platform/device (`touch_client_info`), notifications, last health sync, watch days, food/workout, AI today, problems, own log-ins. **Log in as** (owner, 23 Oct: full actions, user not told, no reason): `admin-users` action `impersonate` (magic-link session made server-side, no email), private `impersonation_log`; `lib/impersonation.ts` keeps the admin refresh token; orange strip "As … · Back to admin" at the very top (moved from the bottom 1 Dec 2026 – it hid save buttons, + buttons and pop-up options; the app moves down by its height via `html.impersonating`, so it covers nothing); Log out returns to admin (never signs the person out elsewhere); push token claim, Health auto-sync and Health sync connect are blocked while impersonating. Never for admins. |
| Yoga | Done | 23 Oct 2026 | 20 shared exercises, group "Yoga", timed; MET Surya Namaskar 3.8, breathing/relaxation 1.3, other poses 2.5. |
| Kannada | Built and browser-tested (client screens) | 23 Oct 2026 | Me → Language (English / ಕನ್ನಡ), saved in `profiles.language`, applied on login. `src/i18n/i18n.ts` (`useT()` in components, `tr()` elsewhere; English text is the key; missing = English; `dateLocale()` for dates/times) + `src/i18n/kn.ts` (~810 strings, machine-assisted – **native speaker should review**). Client and trainer screens converted by a codemod (admin stays English). Use whole sentences with `{n}` placeholders, never "x" + "of" + "y" pieces (word order differs in Kannada). AI insights written in Kannada for Kannada users; food names, exercise names, server messages and push texts stay English. |
| Log a meal improvements | Built and browser-tested | 24 Oct 2026 | Photo screen: **Type it instead**. After a photo: **Detailed analysis (~30 s)** or **Quick estimate (~20 s)** with a countdown (`food/Countdown.tsx`, "Almost done…" after 0); the photo uploads while the person chooses. Server `analyze-meal` `detail`: detailed = closer-look prompt + thinking 'medium', 22 s per model / 32 s total; quick = thinking 'low', 10 s per model / 24 s total (`generateJson` `budgetMs`; after a timeout the Lite models are tried next). **Re-estimate** button on an item whose name or portion was changed (log and edit pages) → `analyze-meal` `item` mode, one item, counts against the follow-up allowance (15/day); keeps the person's wording, takes the AI numbers. Measured 24 Oct: quick 5–16 s, detailed ~32 s, re-estimate ~7 s. |
| AI coach (phases 1–3) | Built and tested with test clients (dry run); admin screens need the owner to test | 27 Oct 2026 | See `docs/ai-coach.md`. AI trainer account "FitCoach AI Coach" (set up, banned from login) + 4 safe starter plans + 6 gentle exercises; `exercises.safety_tags` (senior/knee/back/low-impact) enforced by the server for every coach workout. Tables `coach_playbook`, `coach_day_plans`, `coach_notes`, `coach_queries`, `coach_runs`, `coach_actions` (undo log); `profiles.health_conditions`/`doctor_ok`/`coach_consent_at`; `meal_logs.coach_*`. Day coach on Groq (Ask coach `/coach` with code red-flag replies + escalation; morning/evening notes via pg_cron `coach-tick`). Head coach = Claude scheduled task daily ~7:30 (`scripts/coach-fetch.mjs` → review photos → `coach-apply.mjs`); modes off / **dry_run (default)** / live; targets and plans always need admin OK; big meal fixes become Accept/Keep-mine suggestions. Admin → AI Coach tab (mode, people, approvals, escalated questions, reports, undo, playbook). Client: Today coach card + consent, coach-chosen workout day/rest, meal "Checked/adjusted by coach". Insights and weekly summaries now Groq-first. Gemini vs Groq test 26–27 Oct: Gemini for photos/voice (Kannada), Groq GPT-OSS 120B for chat; GPT-OSS 20B unsafe (supplement advice) – never used. Temporary `ai-bench` function to remove at go-live. |
| AI coach – chat + admin redesign, aggressive test | Done and browser-tested (chat as a test client; admin screen with sample data – needs the owner to try with real data) | 27 Oct 2026 | **Chat:** remembers the last 10 messages (3 days) incl. head-coach/admin replies; answers the actual question first, short follow-ups refer to what was just discussed; compact person summary (fewer tokens = more Groq answers, ~4 s one-to-one); Kannada never via Qwen (poor Kannada); emergency reply only when the new message itself mentions a symptom; "passed to head coach" once per topic (12 h); no supplements incl. protein powder; app retries once when AI is busy; input clears at once, message shows immediately, "Coach is typing…", answer shown as soon as it arrives, starter chips, Enter sends on a computer. **Admin AI Coach tab** rebuilt (`AiCoachView.tsx`): To do / Reports / History / People; proposals grouped by person with Approve all (one request, `approve_many`, 6 in parallel), plain-language cards (meal photo + old → new kcal + items + reason, note text, plan days, question being answered), cards disappear instantly. Dev-only preview `/dev/ai-coach` (sample data, not in production build). **Aggressive test (8 test clients + 2 trainers):** 38 concurrent multi-turn chats ×2 rounds, 12 edge/security cases, 16 notes at once, 27 head-coach actions incl. 11 deliberately bad ones (all blocked), approve_many/reject/undo/answer – all correct. Known limit: Groq free tier ≈ 8k tokens/min, so 8 people chatting at the same moment fall back to slower Gemini (10–20 s). Test-only: coach accepts `x-test-secret` for admin actions on @fitcoach.test accounts (remove at go-live). |
| AI coach – two ways (AI-only / trainer + AI assistant) | Done; 33-check server test, RLS checks, browser (trainer screen, assisted client card) | 27 Oct 2026 | Owner: the AI coach works with or without a human trainer. `trainer_clients.ai_assist` (trainer switches it on the client Overview, or admin; not for AI-only clients) and `profiles.ai_auto_apply` (trainer: approve all vs auto small changes). The head coach reviews both kinds; assisted clients' changes become proposals for **their trainer** (the global dry-run/live mode still applies), never `assign_plan` (the trainer owns the plan); flags and escalations go to the trainer (red flags also to admins); trainers get a push with the number of suggestions. Trainer: Clients → AI assistant banner → `/trainer/assistant` (same approval screen, their clients only; flags have "Got it"); the coach function accepts a trainer JWT for approve / approve_many / reject / undo / answer / save_playbook (own clients only) + set_assist / set_auto_apply. RLS: trainers read `coach_actions` and their clients' playbook pages; no run reports, no shared playbook. Client card and chat say "Ravi's AI assistant"; the hand-off line names the trainer. Test helper `assist_setup` (clients 1–4 AI-only, 5–6 trainer 1, 7–8 trainer 2). |
| Code hygiene + AI API review | Done; 18-check regression + Deno type-check of changed functions | 28 Oct 2026 | Duplicate server helpers (secret check ×7, todayIn, addDays, isoWeekday) → `_shared/util.ts`; unused `getLanguage`, `LOG_TYPE_LABELS` removed; temporary `ai-bench` function removed (code + deployed). **Groq** (per Groq docs): strict `json_schema` structured outputs (schema converted in `_shared/ai.ts`, no longer pasted into prompts), `max_completion_tokens`, default temperature, `reasoning_effort` low (GPT-OSS, `include_reasoning: false`) / none (Qwen), `retry-after` respected on 429. **Gemini**: 408/504 treated as temporary like 5xx (Google error guide); Detailed photo "look" step validated with zod before use. Day-coach notes use the compact person summary (fewer tokens). **Gotcha (crash, 28 Oct): never put a conditional child inside IonRouterOutlet** (e.g. `{import.meta.env.DEV && <Route/>}`) – in production it is `false` and Ionic's router reads `.type` of it → "Something went wrong" for everyone; the dev-only preview route was removed. Gotcha: in a shared Deno module, `export { x } from` does not make `x` usable inside that file – import it too. Open: 4 old Deno strict-type warnings in calendar-session/push-key code (run fine); Gemini temperature kept at 0 for meal estimates (most consistent in our tests). |
| AI coach client background | Done; chat test with a week of meals + weigh-ins, notes, digest | 28 Oct 2026 | Owner: "give it complete access … a background of each client". `_shared/background.ts` `clientBackground()` builds, fresh on every request (~1,000 tokens): time on app, goal detail, injuries, weight 90 days (first/latest/change), waist, target history, food 30 days (days logged, avg kcal/protein, usual meal times, late dinners, skipped breakfasts, 12 most-eaten foods), training 30 days (plan, workout days, last workout, top exercises, avg steps/active kcal/sleep), water 7-day avg, sessions (next, attended/missed), latest shared weekly summary, latest Stats focus, shared meal ideas, recent coach notes. Used in Ask coach, day notes and the head coach digest; `personSummary` meals now cover 7 days (chat gets `last_7_days_food`). Digest builds 5 people at a time (12.6 s → 8.6 s for 9 people). Tested: "How was my week?", usual breakfast, weight trend, "dinner 2 days ago" all answered from data (2.6–5.5 s). |
| Test users deleted | Done (owner ran `node scripts/delete-test-users.mjs`; verified) | 28 Oct 2026 | All 10 @fitcoach.test accounts and their data removed (meals, workouts, AI coach chats/changes, 188 test meal photos) plus the 8 TEST head-coach runs; 0 leftovers; real accounts and the owner's photo used in tests untouched. Cleanup now deletes photos in date sub-folders. Then (same day) all test-only code removed: `test-users` function (code + deployed), `TEST_USERS_SECRET` (server + local `.env.test.local`), `x-test-secret` admin path and TEST-report handling in `coach`, the @fitcoach.test cap bypass in `analyze-meal`, `scripts/load-test.mjs`, `scripts/delete-test-users.mjs`. Verified: test endpoint 404, old test header refused, coach digest and analyze-meal still work. To load-test again later, rebuild a test helper from git history (commit a95a164). |

| Welcome email | Done (owner checked the test email: links + both PDFs) | 28 Oct 2026 | See `docs/welcome-email.md`. Admin → Add user emails the person (Gmail SMTP 465 as nidhi@samhithe.in, own small client `_shared/email.ts`): iPhone link + Add to Home Screen, Android APK link, how to log in, and `FitCoach-android-setup.pdf` / `FitCoach-iphone-setup.pdf` / `FitCoach-user-guide.pdf` (how to use every feature, `/guides/how-to-use.html`, added 28 Oct) attached (from `public/guides`, rebuilt with `scripts/build-guides.ps1`). Creating never fails because of the email – the screen shows sent / reason. User page → **Send welcome email** (action `welcome`). Supabase Edge Functions can reach smtp.gmail.com on 465 and 587 (checked 28 Oct). Gotcha: a TLS socket write can send only part of a big buffer – `writeAll` loops; every read has a 20 s limit and errors name the SMTP step. |
| Update popup | Live on web; APK 0.1.0.15 published with the same signing key. Browser-tested (real service worker updates: old build → new → newer; Android simulated); **not yet tried on a real phone – the owner has no Android phone, so ask an Android user to confirm the install** | 5 Nov 2026 | `src/features/update/`. Web/iPhone: `registerType: 'prompt'`, checks on open, on resume and every 30 min; the new service worker waits for **Update now** so the app never restarts mid-typing. Pages from older builds don't answer its `CAN_PROMPT_UPDATE` message, so it takes over at once and they reload by themselves. Android: build number vs `app_update_info()` (`app_settings.latest_android`); **Update now** opens the latest release's APK in the browser, then shows the install steps. **Later** = 24 h (a newer Android version asks at once); `min_code` removes it. Shown on /login and home/Me screens only, not mid-task. Me → **Check for updates**. `android.yml` now publishes the release and announces it (`-f publish=false` to skip); see docs/android-release.md. APKs up to 0.1.0.14 have no popup. |
| AI assistant crash fix | Live on web; Android gets it with the next APK. Checked with the real save settings and a planted broken copy in a browser; not tried logged in on a phone | 5 Nov 2026 | `t.meals.get is not a function` on /trainer/assistant and the admin AI Coach tab after reopening the app. **Gotcha: data kept on the phone by TanStack persist goes through JSON, so a query result must not hold a Map, Set or Date** (a Map comes back as `{}`). `admin-coach` is no longer saved (`NOT_SAVED` in `lib/queryClient.ts`; it also held expiring photo links); `buster` bumped so old copies are dropped, which also clears every screen's saved data once. |
| Consent update | Built and browser-tested in simulation | 5 Nov 2026 | `CONSENT_VERSION` 2026-11-05. Text now matches the app: Groq (with Gemini backup) for insights, summaries and meal ideas for everyone, not only AI coach; server in Seoul, not Mumbai; backups keep photos 35 days and other data 90 days. `ConsentUpdate` overlay asks onboarded clients and self-tracking trainers once, in English or Kannada, and never while the admin is logged in as them. Photo cleanup now daily, so "7 days" is true. Android gets the overlay with the next APK. Kannada text needs a native speaker's review. |
| AI coach on Gemini, server-side | Head coach and chat live; run tested (3 people, 9 photos, 0 failures, dry run). Stronger chat context live, tested with 6 real questions on the owner's client account (3.5–7 s). First automatic run 6 Nov 7:00 IST: 3 people, 0 failures, 0 refused | 5 Nov 2026 | Owner: no PC needed, AI trainer on Gemini (API key on nidhi@samhithe.in; the Gemini chat app itself can't be connected). pg_cron `coach-head-tick` every 5 min 06:30–09:55 IST, run starts 7:00, one Gemini call per person, `coach_runs.progress`, 3 tries. Mode stays dry run. Consent text updated, `CONSENT_VERSION` not bumped: the 3 people on the coach haven't seen the wording about Google's use. First run corrected 0 of 10 meals; Gemini partly checks its own estimates, so compare for a week. Claude PC task deleted; `coach/HEAD_COACH.md` kept as a manual fallback. |
| How much should I eat? | Live on web (6 Nov). Rules unit-tested (10 tests); screens tested at 375 px with sample data in English and Kannada; real AI tested with 4 real photos and 6 typed cases through the coach-key `portion_preview` (saves and counts nothing). **Not yet tapped through logged in on a real phone.** Android gets it with the next APK | 6 Nov 2026 | Log food → after the photo: pick the meal → *How much should I eat?* `analyze-meal` `advice: true`: the AI reads the plate in household units (count, unit, grams); `_shared/portion.ts` works out the amounts, not the AI. Meal budget from the calories left and a normal share per meal, with a cap and a minimum per meal; the day never counts as below 1,200 kcal (women) / 1,500. Protein foods and light sides stay whole, the rest is reduced first, in real amounts (half a chapati). Counts as 1 AI estimate. No target = whole-plate estimate plus a note. Logging: *Log this portion* or *I ate the full plate*, both editable. Only for today. Test finding: food recognised correctly in all 4 photos, but quick readings ran low (370 vs 520 kcal logged by the person for a large dosa, 12–29% low across the 4 after a prompt fix; the person's numbers aren't proof either). Watch this with real use. Five empty 502s from the coach function right after deploying; none on the rerun, cause not confirmed. No test accounts: production is the only database. |
| Full-day portion planner | Live on web (8 Nov). 16 rule tests pass; screens tested at 375 px with real calculator output in English and Kannada; real AI tested on 4 real photos and 5 typed cases on the owner's client account. The unlogged-meals message itself wasn't seen on screen. **Not yet tapped through logged in on a real phone.** Android gets it with the next APK | 8 Nov 2026 | Owner (7 Nov): all four of calories, protein, carbs and fat firm at 90–110% by end of day. `_shared/portion.ts` works out real amounts across the day (meal share of what is left; dinner takes the rest), can suggest more than the photo shows, keeps amounts in proportion to how the food was served, and offers up to 2 additions that suit the meal. `_shared/foodTable.ts`: general nutrition values per unit for ~30 common foods replace the AI's guess; not lab values. `scripts/portion-sim.ts` measures whole days. Share of simulated days with all four in range, plan followed exactly, additions eaten: 1650 kcal/110 g ~33%, 2100 kcal/110 g ~91%, 2050 kcal/150 g 0%. Food cooked alone: ~0% for all three (protein). With reading, serving and kitchen differences (table in use, 5% bias assumed): ~11%, ~49%, 0%. If readings are 15% low for every food: ~0–1%. High-protein targets need about 27–29% of calories from protein; typical home vegetarian meals have about 13%. Real test found a 1,820 kcal dinner when nothing was logged: breakfast and lunch not logged now count as normal portions (`assumed_meals`, shown to the person), and a meal's limit and minimum are hard rules. |
| New look: design B + Ascent ring logo | Live on web. Checked at 375 px in light and dark with sample data (client Today, Food, Log meal, Workouts, Stats, Me; trainer Clients; admin; login), no console errors. **Not yet seen on a real phone.** Android: APK 0.1.0.16 published 8 Nov with the new look, portion planner, consent update and crash fix – not yet installed on a real Android phone | 8 Nov 2026 | Owner chose design B "warm home" and the Ascent ring logo (ring open at the top, saffron chevron rising into the gap, cream lower chevron, terracotta tile) after several rounds; owner's taste: sporty and premium, not simple or childish. Colours: primary #B8492A (white text passes AA), saffron #F2A33A, cream page #FBF6EE, ink #2B1A12, warm neutrals replace Ionic's greys (`--ion-color-light`); dark mode warm browns. Headers are cream with dark serif titles (`--fc-serif`, the phone's own serif, no web font) even where pages ask for `color="primary"`. Today: date, serif greeting, thali-style day ring (`DayProgress`), one big "How much should I eat?" button with the meal due now, "Or type what you ate". Five tabs kept: the mockup's four tabs dropped Workouts, which a fitness app needs. Logo: `public/icon.svg` (web icons generated at build), `scripts/make-icons.cjs` + `npx @capacitor/assets generate --android` for Android, `ic_stat_notify.xml` for notifications. Login name in the logo's italic style. |
| Onboarding finalised + WhatsApp setup codes | Live on web (9 Nov). Migration pushed, `setup-login` + `admin-users` deployed, RLS checks pass (new checks for setup tables and `start_ai_target`), starting target tested in a rolled-back transaction (woman 58 lose → 1,200 kcal floor, man 36 build → 2,500, pregnancy → none, no duplicates), wrong codes refused, onboarding screens checked at 375 px with sample data. **Not yet tried with a real new person on a phone.** Android gets it with the next APK | 9 Nov 2026 | Owner chose (8 Nov): setup link + email code, auto starting target, all four extra steps. **Setup codes:** Admin → Add user success / user page → *WhatsApp setup link* → `admin-users` `setup_link` (8 chars like KX7P-M3QD, no 0/O/1/I/L, SHA-256 in `setup_links`, single use, 7 days, new one replaces old, never for admins) → message with `WEB_APP_URL/setup#CODE` (fragment, not sent to servers) + Android APK steps; *Send on WhatsApp* opens wa.me (adds 91 to 10-digit numbers). `/setup` page: iPhone Safari → Add to Home Screen steps (home-screen app keeps its own login), Android browser → install app, else one tap. Login page → *I have a setup code*. `setup-login` (public): refuses all tries after 30 wrong codes in an hour (`setup_attempts`); session made server-side like *Log in as* (`_shared/session.ts`). **Onboarding** (`OnboardingPage.tsx`): welcome → privacy (+ AI coach terms, `coach_consent_at` saved together, so no Today consent card) → about you → starting target (AI-only clients: `start_ai_target()` RPC, Mifflin light activity, floor 1,200 women / 1,500 others, protein 1.2–1.5 g/kg capped at 25% of kcal, never overwrites, none in pregnancy; human trainer → "Ravi will set it") → reminders (`DeviceCard`) → phone activity (`HealthSyncSetup`) → log your first meal (photo / type / later). `onboarded_at` is set only at the last step; reopening resumes after About you. Finishing opens the chosen page via `afterOnboarding.ts` (read by `RequireRole`, 30 s). Trainers skip the target step. |
| Human review fixes | Live on web (13 Nov). 13 burn checks (`scripts/burn_test.ts`, 7 fail on the old code) + 16 portion tests pass; screens checked at 375 px with sample data in Android and iPhone styling, light and dark. **Not yet seen on a real phone.** Android gets it with the next APK | 13 Nov 2026 | From the 12 Nov "think like a human" review. **Burn double count (iPhone):** `resolveBurn` added BMR for the hours the watch was off on top of Apple's resting energy, which already covers the whole day (real data: ~1,900–2,200 kcal whether worn 7 or 16 h) – burn was 600–1,300 kcal too high. Now the phone's resting number is used as it is when it reaches 80% of BMR-so-far (`RESTING_COMPLETE`), else BMR so far, never both. **Water card** showed a blank at 0 ml. **Onboarding** kept the scroll position between steps (About you opened half-way down). **Workouts tab** ignored the coach's day pick / rest day that Today shows – both now use `todaysWorkout()` in `workouts/model.ts`. **Wording:** `useGuide()` (coach / trainer / self) picks "your coach" vs "your trainer" in portion advice, no-target note, no-plan note and Health sync; `plural()` in `i18n.ts` replaces "day(s)", "glass", "item(s)", "photo(s)"; About you labels above the box with examples; "Prefer not to say" wraps. **iPhone fields:** Ionic draws fill="outline" boxes only in Android styling, so on iPhone every text field was plain text with no box (login "Email" looked like a label) – `design.css` now gives them a border. Still open (owner to decide): starting target for people with health conditions, portion planner aims, coach dry-run approvals. |
| Workouts restructure | Live on web (29 Nov). Migration pushed, RLS checks pass (new section), `coach` + `cron-meal-reminders` deployed; screens tapped through at 375 px in light and dark with sample data (trainer Workouts, workout and weekly plan editors, assign, client page Workouts; client Workouts, muscle map, Today), no console errors. **Not yet tried on a real phone.** Android gets it with the next APK | 29 Nov 2026 | Owner (29 Nov): trainer groups exercises into a **Workout** (`workout_templates`) and workouts into a **Weekly plan** Mon–Sun (`week_plans`, up to 3 per day, empty day = rest). Assigning (`assign_week_plan` RPC) gives each person **their own copy** in `workout_plans` (`client_id`, `week_plan_id`; `plan_days.weekday`), editable for them from the client page without touching the library; `plan_assignments.end_date` (until changed or 2–12 weeks). Old rotating plans keep working. A missed day this week can be done another day ("Missed this week – do one today?"). **Muscles:** `exercises.primary_muscles` / `secondary_muscles` (19 keys, `muscle_keys()`; helper muscles count half a set) and `place` gym/home/both; 49 shared exercises tagged. 2D front/back **muscle map** (`workouts/MuscleMap.tsx`) – % = sets done ÷ sets planned this week (no plan: 10 sets per muscle); on client Workouts, trainer client page, workout and weekly plan editors ("Not trained this week"). **How they train** on the client page: in person / online, gym / home (`set_training_setup`); home clients get a warning when a plan has gym exercises; exercise picker filters by place and muscle. Trainer tab renamed Workouts. **Trainer's list loaded 1 Dec** (migration `trainer_exercise_list`): he kept all 126 rows and answered the questions; 76 new shared exercises (148 shared in all) with muscles, place, safety tags and cues – new group *Warm-up* (dynamic stretching before, static after, as he asked), donkey kick vs butt kicks, dumbbell low-to-high fly, seated clap, combination moves as one exercise, pelvic floor hold; squats and forward bends not tagged knee/back friendly (his rule). Burn estimate: Warm-up MET 2.5, pelvic floor 1.3. Starter plans: the trainer builds them himself in the app (owner, 1 Dec) – not built by us. New text not yet in Kannada. Not built: 3D figure, automatic home swaps. |
| ChatGPT / Claude / Gemini | Copy for AI live on web (1 Dec). Connector function deployed and tested with a real session on the owner's client account (7 tools, test meal and water removed); screens checked at 375 px with sample data. OAuth 2.1 server switched on by Claude 1 Dec (`config push`, only the 3 OAuth settings changed); full sign-in flow tested end to end (register → approve → token → tools → refresh → disconnect = 401). **Not yet tried from inside the real Claude / ChatGPT apps.** Android gets the Me button with the next APK | 1 Dec 2026 | Owner (1 Dec): build both. **Copy your data** (Me → Use with ChatGPT, Claude or Gemini): server-built text of the person's own targets, food (meal detail 7 days), workouts + plan, activity, water, weight; 7 or 30 days; works with any chatbot, nothing sent until pasted. **Connector** `mcp` (MCP, stateless JSON): sign-in through Supabase Auth OAuth 2.1 server + dynamic registration, consent page `/oauth/consent` (not for admins / unfinished onboarding / while 'logged in as'), login returns there (`auth/afterLogin.ts`). Tools read profile/targets, food, workouts, activity, weight; write only `log_meal` (source 'assistant', ≤25/day, up to 7 days back) and `log_water`. Person's own token for everything (RLS); Disconnect in Me revokes at once. Gemini's app takes no custom connectors – Copy only. New text not yet in Kannada. |
| New exercise with AI | Live on web (7 Dec). `coach-ai` deployed; real AI tested with 8 names on the admin account (1.6–7.4 s; misspelt "bulgarian split sqat" fixed, "pizza" refused, "Surya namaskar" kept as typed); screens tapped through at 375 px in light and dark with sample data (library → new exercise, workout → picker → "Add … as a new exercise" → saved and added, duplicate warning). **Not yet tried by the trainer on a real phone.** Android gets it with the next APK | 7 Dec 2026 | Owner: trainer types an exercise that isn't in the library, AI fills the details, trainer checks and adds it. `coach-ai` action `exercise_draft` (trainer/admin, 40/day via `ai_usage` 'exercise-draft', Groq first then Gemini, saves nothing): sentence-case name, muscle group, equipment, main/helper muscles (only the 19 keys), place, log type, 2–3 form cues, `recognised` false for non-exercises. `ExerciseForm`: **Fill details with AI** / Ask AI again for new exercises, "Filled in by AI – estimate, check every field" note, "Already in the library as …" warning. `ExercisePicker` (trainer's own workouts, plans, logging for a client): **Not in the list? Add "…" as a new exercise** → form with the search text → *Save to my library and add* puts it in the trainer's own library and straight into the workout. Safety tags and demo links are left for the trainer (AI never invents links). New text not yet in Kannada. |
| Workout parts, edit logged sets, muscle periods | Live on web (8 Dec). Migration pushed, `coach-ai` deployed (AI fills the part: tested jumping jacks → cardio, hamstring stretch → stretch, arm circles → warm-up, goblet squat → workout); 16 burn checks pass; trainer log page, client history and muscle period list tapped through at 375 px with sample data (copy of the real 8 Dec session); the app's own calorie and muscle code run on Bharath Client's real 8 Dec workout (read only). **Not yet tried by the trainer on a real phone.** Android gets it with the next APK | 8 Dec 2026 | Owner feedback 8 Dec. **Parts:** `exercises.category` warm_up / workout / stretch / cardio (backfilled: Cardio group → cardio, Warm-up group + Surya namaskar → warm-up, yoga and every "stretch" except dynamic → stretch, rest → workout); set in the exercise form ("Part of the session") and by the AI lookup. Log pages (trainer, plan day, own workout) show Warm-up, Workout, Stretch, Cardio headings; history lists each day in that order. **Trainer log page:** newest exercise on top within each part, newest set on top, input row above the sets; each set has change (✎) and remove (confirm) for what that person logged (RLS unchanged: trainers change only their own sets); client page → Logged workouts → **Change** on days the trainer logged opens `/trainer/clients/:id/log?on=date` at the time they logged. **Minutes or reps:** timed exercises have a Minutes / Reps switch (reps saved with no minutes; burn counts it as one 2.5-minute set, not 0). **Muscles worked:** pick list Today / This week / Last week / Choose dates (up to 92 days); target = the weekly plan's sets for those weekdays (this week = whole week), no plan = 10 sets a week spread over the days. Burn estimate unchanged otherwise: MET by exercise type × body weight × time; height only in resting burn (BMR). Real session 8 Dec (27 sets, ~35 min): estimate 342 kcal – likely high because 2.5 min per set assumes ~67 min; not added if the watch was worn then. New text not yet in Kannada. |
| Technical debt clean-up | Done; web deployed, coach + calendar-session functions deployed, coach digest checked on the live server | 11 Dec 2026 | **Packages:** React Router 6 → 7.18 (Ionic 9.1 supports it; app uses only Route/Navigate/matchPath/useLocation/useParams), Ionic 9.1, Firebase 13.5, minor updates; `npm audit` 0 (overrides pin tar 8, glob 14, css-what 8 for build tools; `@capacitor/assets` 4). Logged-out routes checked in the browser; logged-in screens not tapped through. **Not upgraded (decide later):** Capacitor 9 (needs a new APK and a real Android phone), TypeScript 7, Supabase CLI v3 – v3 asks for a typed confirmation before any command on production, so scripted `db query`/deploys stop; staying on v2. **Tests:** `npm test` (Vitest) – food totals, starting targets, workouts (rotation, weekly plan, coach pick, catch-up), muscles, stats; the Deno burn and portion tests run in it through a `Deno.test` shim (89 tests). Tests found a rounding drift in meal gram totals (rounded after every item) – fixed. **CI** `.github/workflows/ci.yml`: lint, tests, build, and `deno check --no-config` of all functions on every push (fixed the last 4 Deno type errors). No `any` left in server code. **Split:** `coach/index.ts` (1,800 lines) → `common`, `actions`, `head`, `day`, `admin` + index; admin `AiCoachView` → `AiCoachSections`, `AiCoachCards`, `aiCoachShared` (token-for-token identical code). **Kannada:** 255 missing texts added (only admin screens stay English) – machine-assisted, needs a native speaker. `queryClient`'s lazy import of errorLog is intentional (avoids a queryClient → errorLog → impersonation → queryClient loop); the build warning about it is harmless. |
| Exercise type switch + hold sets | Live on web (15 Dec). Migration pushed, RLS checks pass (new section), `coach` + `mcp` deployed; 94 tests pass; logging screen tapped through at 375 px with sample data (reps + hold set, hold-only set on the same exercise, kg + reps + hold, Plank with four options, Push-up moved to Cardio, client history and personal bests). **Not yet tried by the trainer on a real phone.** Android gets it with the next APK | 15 Dec 2026 | Trainer feedback. **Type:** every exercise card on a log page shows its part (Warm-up / Workout / Stretch / Cardio) as a button for trainers and admins → pick another → `set_exercise_category()` RPC (admin any; trainer own + shared, not another trainer's; clients never). It changes the exercise everywhere it is used, for every trainer. **Holds:** `workout_logs.hold_seconds` (1–3,600); each set is Reps, Hold, Reps + hold, or Minutes (timed only), chosen per set and starting like the previous one; kg still asked on weights. Shown as "12 reps + 20 s hold", "45 s hold", "24 kg · 30 s hold"; longest hold is its own personal best; burn counts a set as 2.5 min, or the hold + 1 min when longer. AI coach background and Copy-for-AI data include holds. New text in Kannada (machine-assisted). |
| Backups to Google Drive + restore test | Done; full restore of the database tested (43 tables, 2,908 rows, 14 accounts identical; admin, trainer and client logins and RLS checks pass on the copy) | 25 Dec 2026 | Database backup nightly, photos weekly, encrypted, second copy in nidhi@samhithe.in's Drive (`scripts/connect-drive.mjs`, `drive-upload.mjs`); passphrase kept outside that account. `restore-test.yml` (by hand) rebuilds the newest Drive backup on a throwaway GitHub machine; `scripts/restore-sql.mjs` makes one all-or-nothing SQL file and refuses any project that has accounts. **Gotcha:** in `backup-passphrase.txt` the passphrase is line 2. Not tested: photos (none existed), a real new Supabase project, functions and secrets. See `docs/backup-restore.md`. |

### Deferred – do at the end (after Milestone 11)
- **Before growing past ~20 users** (discussed 19–21 Oct 2026, owner: "later"): (1) daily check that pushes the admin a warning when database, photo storage or AI use passes 70% of the free limits; (2) progress photos compressed to ~70 KB instead of ~100 KB (worst case at 50 users ≈ 0.65 GB instead of 0.9 GB of 1 GB); (3) only if the warning fires: move progress photos older than a year into the encrypted backups. Estimates: 50 clients ≈ 190 MB database / 0.3–0.9 GB photos per year; RAM ~60% is fixed Postgres overhead, not per user.
- **AI speed** (21 Oct 2026): estimates took ~30 s – the answering model spent ~22 s "thinking". Now `thinkingConfig.thinkingLevel = 'low'` (dropped automatically if a model rejects it) → AI 2–4 s, whole estimate ~7–8 s. Busy models (Google 503/500 "high demand") now also fall through to the next model, skipped 2 min. `analyze-meal` returns `ai_timing` (models tried + seconds each) for diagnosing. Still open: the "skip exhausted/busy model" memory is per server instance – sharing it in the database would save another ~0.5–1 s.
