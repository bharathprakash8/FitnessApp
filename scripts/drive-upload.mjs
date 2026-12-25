// Second copy of an ENCRYPTED backup in the owner's Google Drive (used by backup.yml).
// Uploads the file to the "FitCoach backups" folder, checks it arrived intact, then deletes
// copies past their age limit. The drive.file permission only reaches files made by this app.
// Needs DRIVE_CLIENT_ID, DRIVE_CLIENT_SECRET, DRIVE_REFRESH_TOKEN (scripts/connect-drive.mjs).
//   node scripts/drive-upload.mjs <file.gpg> <name prefix> <days to keep>
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';

import { accessToken, backupFolder, driveJson } from './drive-api.mjs';

const [file, prefix, keep] = process.argv.slice(2);
const keepDays = Number(keep);
if (!file?.endsWith('.gpg')) throw new Error('Only encrypted .gpg files may be uploaded');
if (!prefix || !(keepDays > 1)) throw new Error('Usage: drive-upload.mjs <file> <prefix> <days>');

const { DRIVE_CLIENT_ID, DRIVE_CLIENT_SECRET, DRIVE_REFRESH_TOKEN } = process.env;
const token = await accessToken({
  client_id: DRIVE_CLIENT_ID,
  client_secret: DRIVE_CLIENT_SECRET,
  refresh_token: DRIVE_REFRESH_TOKEN,
  grant_type: 'refresh_token',
});
const folder = await backupFolder(token.access_token);
const bytes = readFileSync(file);
const md5 = createHash('md5').update(bytes).digest('hex');

const start = await fetch(
  'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,md5Checksum',
  {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token.access_token}`,
      'Content-Type': 'application/json',
      'X-Upload-Content-Type': 'application/octet-stream',
    },
    body: JSON.stringify({ name: basename(file), parents: [folder] }),
  },
);
const target = start.headers.get('location');
if (!start.ok || !target) throw new Error(`Drive upload could not start: HTTP ${start.status}`);
const sent = await fetch(target, { method: 'PUT', body: bytes });
if (!sent.ok) throw new Error(`Drive upload failed: HTTP ${sent.status}`);
const saved = await sent.json();
if (saved.md5Checksum !== md5) throw new Error('The copy in Drive does not match the backup');
console.log(`Saved ${basename(file)} to Google Drive (${bytes.length} bytes, checked)`);

// Same limits as the privacy text in the app; a day early so they are never exceeded.
const cutoff = new Date(Date.now() - (keepDays - 1) * 86_400_000).toISOString();
const q = `'${folder}' in parents and name contains '${prefix}' and createdTime < '${cutoff}'`;
const old = await driveJson(
  token.access_token,
  `files?${new URLSearchParams({ q, fields: 'files(id,name)', pageSize: '1000' })}`,
);
for (const f of old.files.filter((f) => f.name.startsWith(prefix))) {
  await driveJson(token.access_token, `files/${f.id}`, { method: 'DELETE' });
  console.log(`Deleted old copy ${f.name}`);
}
