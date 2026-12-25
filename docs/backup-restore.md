# Backups and restore

A GitHub job (`.github/workflows/backup.yml`) backs up the **database every night at 00:00 IST** and
the **photos every Monday at 00:00 IST** (GitHub may start it a few hours late). It can also be
started by hand (GitHub → Actions → **Backup** → **Run workflow**).

- **Database** – every table (profiles, meals, workouts, sessions, summaries…), all login
  accounts, and the database structure (`supabase/migrations`): kept **90 days**, file
  `fitcoach-db-YYYY-MM-DD.tar.gz.gpg`.
- **Photos** – progress photos and meal photos younger than 7 days: kept **35 days**, file
  `fitcoach-photos-YYYY-MM-DD.tar.gz.gpg`.
- Both are **encrypted** (AES-256) before they are stored. This repository is public, so nobody
  can open them without the passphrase.

## Second copy in Google Drive

Each encrypted file is also saved in the folder **FitCoach backups** in the Google
Drive of nidhi@samhithe.in, with the same 90 / 35 day limits (the app's privacy text promises them). The permission
(`drive.file`) reaches only files this job made, nothing else in the Drive. Keep the passphrase
**out of that Google account**: together they would open everything.

Connect or reconnect (for example after "Google sign-in failed: invalid_grant"):

1. Google Cloud project **fitcoach-be9f6**: Google Drive API enabled, OAuth client of type
   **Desktop app** created, its JSON file downloaded.
2. `node scripts/connect-drive.mjs`, sign in as nidhi@samhithe.in and allow access.
   It stores three GitHub secrets (`DRIVE_*`) without displaying them. Delete the JSON file.

Until it is connected the job saves only the GitHub copy and shows a warning.

## Setup (done 19 Oct 2026)

- GitHub secrets `SUPABASE_SERVICE_ROLE_KEY` (copied from the Supabase CLI straight into
  GitHub, never displayed) and `BACKUP_PASSPHRASE`.
- **The passphrase is in `C:\Users\Bharath\FitCoach-keys\backup-passphrase.txt`.** The first
  line is a note, the second line is the passphrase. A copy is kept outside the nidhi@samhithe.in
  account – without it the backups cannot be opened.
- First run checked on 19 Oct: decrypted, 27 tables, 17 login accounts, 7 photos.

If the service key is ever changed in Supabase, ask Claude to update the GitHub secret.

## Restore test

GitHub → Actions → **Restore test** → **Run workflow** (about 3 minutes). It takes the newest
database backup from Google Drive, rebuilds everything on a temporary machine, compares every row
with the backup, logs in as an admin, a trainer and a client, and runs the privacy (RLS) checks.
It never touches the live project. Run it now and then, and after big database changes.

First run 25 Dec 2026: passed – 43 tables, 2,908 rows, 14 accounts, all identical.

Not covered by the test: photos, Edge Functions and their secrets, and a real new Supabase project
(the test uses Supabase's own local version).

## Restoring (only if something went badly wrong)

Ask Claude to do this with you. Restore into a **new, empty** Supabase project; the script refuses
to run in a project that already has login accounts, so it cannot overwrite the live one.

1. Get `fitcoach-db-YYYY-MM-DD.tar.gz.gpg` from Google Drive → **FitCoach backups** (or GitHub →
   Actions → the run → **Artifacts**) and open it. In `backup-passphrase.txt` the first line is
   only a note: **the passphrase is the second line**.

   ```
   gpg --output db.tar.gz --decrypt fitcoach-db-YYYY-MM-DD.tar.gz.gpg
   tar -xzf db.tar.gz
   ```

2. Structure: `npx supabase link` to the **new** project, then `npx supabase db push` with the
   files from `db/migrations`, and `npx supabase config push` for the login settings.
3. Accounts and data, all or nothing:

   ```
   node scripts/restore-sql.mjs db restore.sql
   npx supabase db query --linked -f restore.sql
   ```

   If the file is too big for that command, run it with `psql` and the project's database
   address. Delete `restore.sql` and `db` afterwards: they hold everyone's data, readable.

4. Not in the backup, set again: the Edge Function secrets (Gemini, Groq, email, Firebase, Google),
   the two Vault secrets for scheduled jobs (`docs/scheduled-jobs.md`), then deploy the functions.
   Without the same `GOOGLE_TOKEN_KEY`, trainers must connect Google Calendar again.
5. Point the app at the new project (Vercel and GitHub `VITE_SUPABASE_*`), check logins. Everyone
   logs in again with a code; Android phones need a new APK.
6. Photos: open `fitcoach-photos-…` the same way and upload the folders back into their buckets.

## Keep-awake job

`.github/workflows/keepalive.yml` calls the database once a day (08:47 IST) so the free project
never pauses. If it ever fails, open the Supabase dashboard – the project may have been paused –
and press **Restore project**.
