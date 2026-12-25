// Turns a decrypted backup folder into ONE SQL file that puts everything back: login accounts
// (same ids, so everyone keeps their data) and every table. For a NEW project that already has
// the structure (migrations) and no accounts – the SQL refuses to run anywhere else, so it can
// never overwrite the live database. It is one transaction: all of it works or nothing changes.
//   node scripts/restore-sql.mjs <backup folder> <output.sql>
// The output holds personal data: never commit or upload it, and delete it afterwards.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [dir, out] = process.argv.slice(2);
if (!dir || !out) throw new Error('Usage: restore-sql.mjs <backup folder> <output.sql>');

const read = (file) => JSON.parse(readFileSync(join(dir, file), 'utf8'));
const literal = (value) => `'${JSON.stringify(value).replaceAll("'", "''")}'`;
const name = (id) => `"${id.replaceAll('"', '""')}"`;

const manifest = read('manifest.json');
const users = read('auth-users.json');
const tables = readdirSync(join(dir, 'tables')).map((f) => f.replace(/\.json$/, ''));
if (users.length !== manifest.auth_users || tables.length !== Object.keys(manifest.tables).length) {
  throw new Error('The backup is incomplete: it does not match its own manifest');
}

const sql = [
  'begin;',
  'set local standard_conforming_strings = on;',
  `do $$ begin
  if exists (select 1 from auth.users) then
    raise exception 'restore: this project already has login accounts - restore only into a new, empty project';
  end if;
end $$;`,
  // Triggers off (they would create profiles again, stamp dates, and so on) and links between
  // tables unchecked while loading; the links are all checked at the end.
  'set local session_replication_role = replica;',
  // The structure files add a few starter rows (exercises, settings); the backup has the real ones.
  `truncate ${tables.map((t) => `public.${name(t)}`).join(', ')} cascade;`,
  `insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, phone,
  raw_app_meta_data, raw_user_meta_data, banned_until, last_sign_in_at, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change)
select '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated', email,
  email_confirmed_at, nullif(phone, ''), app_metadata, user_metadata, banned_until,
  last_sign_in_at, created_at, updated_at, '', '', '', ''
from json_to_recordset(${literal(users)}::json) as u(id uuid, email text,
  email_confirmed_at timestamptz, phone text, app_metadata jsonb, user_metadata jsonb,
  banned_until timestamptz, last_sign_in_at timestamptz, created_at timestamptz,
  updated_at timestamptz);`,
  `insert into auth.identities (provider_id, user_id, provider, identity_data, last_sign_in_at,
  created_at, updated_at)
select id::text, id, 'email', jsonb_build_object('sub', id::text, 'email', email,
  'email_verified', true, 'phone_verified', false), last_sign_in_at, created_at, updated_at
from auth.users;`,
];

for (const table of tables) {
  const rows = read(join('tables', `${table}.json`));
  if (rows.length !== manifest.tables[table]) {
    throw new Error(`The backup is incomplete: ${table} does not match the manifest`);
  }
  if (rows.length === 0) continue;
  const columns = Object.keys(rows[0]).map(name).join(', ');
  const target = `public.${name(table)}`;
  sql.push(
    `insert into ${target} (${columns}) overriding system value select ${columns} from json_populate_recordset(null::${target}, ${literal(rows)}::json);`,
  );
}

sql.push(
  'set local session_replication_role = origin;',
  // Automatic numbers continue after the highest restored one.
  `do $$ declare c record; begin
  for c in select table_name t, column_name col from information_schema.columns
           where table_schema = 'public' and (is_identity = 'YES' or column_default like 'nextval(%') loop
    execute format('select setval(pg_get_serial_sequence(%L, %L), coalesce(max(%I), 0) + 1, false) from public.%I',
      'public.' || quote_ident(c.t), c.col, c.col, c.t);
  end loop;
end $$;`,
  // Every link between tables must point to a row that exists.
  `do $$ declare c record; n bigint; begin
  for c in
    select con.conname, con.conrelid::regclass child, con.confrelid::regclass parent,
      string_agg(format('p.%I = k.%I', pa.attname, ca.attname), ' and ') as matches,
      string_agg(format('k.%I is not null', ca.attname), ' and ') as filled
    from pg_constraint con
    cross join lateral unnest(con.conkey, con.confkey) as u(ck, pk)
    join pg_attribute ca on ca.attrelid = con.conrelid and ca.attnum = u.ck
    join pg_attribute pa on pa.attrelid = con.confrelid and pa.attnum = u.pk
    where con.contype = 'f' and con.connamespace = 'public'::regnamespace
    group by con.oid, con.conname, con.conrelid, con.confrelid
  loop
    execute format('select count(*) from %s k where %s and not exists (select 1 from %s p where %s)',
      c.child, c.filled, c.parent, c.matches) into n;
    if n > 0 then
      raise exception 'restore: % row(s) in % point to a missing row (%)', n, c.child, c.conname;
    end if;
  end loop;
end $$;`,
  'commit;',
);
writeFileSync(out, sql.join('\n') + '\n');
console.log(`Prepared ${users.length} login accounts and ${tables.length} tables.`);
