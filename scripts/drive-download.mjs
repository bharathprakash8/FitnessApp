// Downloads the newest encrypted backup from the owner's Google Drive (used by restore-test.yml).
// Needs DRIVE_CLIENT_ID, DRIVE_CLIENT_SECRET, DRIVE_REFRESH_TOKEN (scripts/connect-drive.mjs).
//   node scripts/drive-download.mjs <name prefix> <output file>
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';

import { accessToken, backupFolder, driveJson } from './drive-api.mjs';

const [prefix, out] = process.argv.slice(2);
if (!prefix || !out) throw new Error('Usage: drive-download.mjs <name prefix> <output file>');

const { DRIVE_CLIENT_ID, DRIVE_CLIENT_SECRET, DRIVE_REFRESH_TOKEN } = process.env;
const { access_token: token } = await accessToken({
  client_id: DRIVE_CLIENT_ID,
  client_secret: DRIVE_CLIENT_SECRET,
  refresh_token: DRIVE_REFRESH_TOKEN,
  grant_type: 'refresh_token',
});
const folder = await backupFolder(token);
const q = `'${folder}' in parents and name contains '${prefix}' and trashed = false`;
const { files } = await driveJson(
  token,
  `files?${new URLSearchParams({ q, fields: 'files(id,name,md5Checksum)', orderBy: 'createdTime desc' })}`,
);
const newest = files.find((f) => f.name.startsWith(prefix));
if (!newest) throw new Error(`No ${prefix} backup found in Google Drive`);

const res = await fetch(`https://www.googleapis.com/drive/v3/files/${newest.id}?alt=media`, {
  headers: { Authorization: `Bearer ${token}` },
});
if (!res.ok) throw new Error(`Drive download failed: HTTP ${res.status}`);
const bytes = Buffer.from(await res.arrayBuffer());
if (createHash('md5').update(bytes).digest('hex') !== newest.md5Checksum) {
  throw new Error('The downloaded file does not match the copy in Drive');
}
writeFileSync(out, bytes);
console.log(`Downloaded ${newest.name} from Google Drive (${bytes.length} bytes, checked)`);
