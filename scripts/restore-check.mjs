// Proves a restored copy is the same as the backup, and that people can log in to it.
// Prints counts only, never personal data (the test's log is public).
//   node scripts/restore-check.mjs <backup folder> <fresh export of the restored project>
// Needs SUPABASE_URL, SERVICE_KEY and ANON_KEY of the RESTORED project.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const [before, after] = process.argv.slice(2);
const { SUPABASE_URL: url, SERVICE_KEY, ANON_KEY } = process.env;
if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(url ?? '')) {
  throw new Error('This check logs in as people, so it runs only against a local test copy');
}
const read = (dir, file) => JSON.parse(readFileSync(join(dir, file), 'utf8'));

// Same text for the same content, whatever the order of columns or rows.
const canonical = (v) =>
  Array.isArray(v)
    ? `[${v.map(canonical).join()}]`
    : v && typeof v === 'object'
      ? `{${Object.keys(v)
          .sort()
          .map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`)
          .join()}}`
      : JSON.stringify(v);
const lines = (rows) => rows.map(canonical).sort();

const problems = [];
const same = (label, a, b) => {
  const [x, y] = [lines(a), lines(b)];
  const left = new Set(y);
  const missing = x.filter((l) => !left.has(l)).length;
  if (x.length !== y.length || missing > 0) {
    problems.push(
      `${label}: ${x.length} in the backup, ${y.length} restored, ${missing} different`,
    );
  }
  return x.length;
};

const names = (dir) => readdirSync(join(dir, 'tables')).sort();
if (names(before).join() !== names(after).join()) problems.push('the list of tables differs');
let rows = 0;
for (const file of names(before)) {
  rows += same(file, read(before, `tables/${file}`), read(after, `tables/${file}`));
}
const account = (u) => ({
  id: u.id,
  email: u.email,
  phone: u.phone,
  app: u.app_metadata,
  user: u.user_metadata,
  banned: u.banned_until,
  confirmed: u.email_confirmed_at,
  created: u.created_at,
});
const users = read(before, 'auth-users.json');
same('login accounts', users.map(account), read(after, 'auth-users.json').map(account));
console.log(`Compared ${names(before).length} tables, ${rows} rows, ${users.length} accounts.`);

// Log in with a 6-digit code as one active person of each role. No email is sent.
const call = async (path, key, token, body) => {
  const res = await fetch(`${url}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { apikey: key, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${path.split('?')[0]}: HTTP ${res.status}`);
  return res.json();
};
const profiles = read(before, 'tables/profiles.json');
const meals = read(before, 'tables/meal_logs.json');
const mealsOf = (id) => meals.filter((m) => m.client_id === id).length;
for (const role of ['admin', 'trainer', 'client']) {
  const [person] = profiles
    .filter((p) => p.role === role && p.is_active)
    .sort((a, b) => mealsOf(b.id) - mealsOf(a.id));
  if (!person) {
    problems.push(`no active ${role} to test with`);
    continue;
  }
  try {
    const link = await call('/auth/v1/admin/generate_link', SERVICE_KEY, SERVICE_KEY, {
      type: 'magiclink',
      email: person.email,
    });
    const session = await call('/auth/v1/verify', ANON_KEY, ANON_KEY, {
      type: 'email',
      email: person.email,
      token: link.email_otp,
    });
    const token = session.access_token;
    if (session.user?.id !== person.id) problems.push(`${role}: logged in as someone else`);
    const seen = await call('/rest/v1/profiles?select=id', ANON_KEY, token);
    const food = await call('/rest/v1/meal_logs?select=client_id', ANON_KEY, token);
    if (!seen.some((p) => p.id === person.id)) problems.push(`${role}: cannot see own profile`);
    if (role === 'admin' && (seen.length !== profiles.length || food.length !== meals.length)) {
      problems.push('admin: does not see everyone');
    }
    if (role === 'client') {
      const own = food.filter((m) => m.client_id === person.id).length;
      if (own !== mealsOf(person.id) || own !== food.length) {
        problems.push('client: does not see exactly their own meals');
      }
    }
    console.log(`Login as ${role}: works, sees ${seen.length} profiles and ${food.length} meals.`);
  } catch (e) {
    problems.push(`login as ${role} failed (${e.message})`);
  }
}

if (problems.length > 0) {
  for (const p of problems) console.error(`PROBLEM ${p}`);
  process.exit(1);
}
console.log('The restored copy is identical to the backup.');
