// One-time: connect the Google Drive that keeps the second copy of the encrypted backups.
// Run it yourself:  node scripts/connect-drive.mjs
// Reads the newest client_secret_*.json in Downloads (or a path you give), opens Google's
// sign-in in the browser and stores the result as GitHub secrets. No secret is displayed.
import { execFileSync, spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { homedir } from 'node:os';
import { join } from 'node:path';

import { accessToken, backupFolder, driveJson, FOLDER } from './drive-api.mjs';

function newestDownload() {
  const dir = join(homedir(), 'Downloads');
  if (!existsSync(dir)) return undefined;
  return readdirSync(dir)
    .filter((f) => /^client_secret.*\.json$/.test(f))
    .map((f) => join(dir, f))
    .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0];
}

const path = process.argv[2] ?? newestDownload();
if (!path) throw new Error('No client_secret_*.json in Downloads. Download it from Google first.');
const client = JSON.parse(readFileSync(path, 'utf8')).installed;
if (!client)
  throw new Error('That file is not for a "Desktop app" client. Create one of that type.');

const verifier = randomBytes(48).toString('base64url');
const state = randomBytes(24).toString('base64url');
const server = createServer();
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const redirect_uri = `http://127.0.0.1:${server.address().port}`;

const url = `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
  client_id: client.client_id,
  redirect_uri,
  response_type: 'code',
  scope: 'https://www.googleapis.com/auth/drive.file',
  access_type: 'offline',
  prompt: 'consent select_account',
  state,
  code_challenge: createHash('sha256').update(verifier).digest('base64url'),
  code_challenge_method: 'S256',
})}`;

const codePromise = new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('No sign-in within 10 minutes')), 600_000);
  server.on('request', (req, res) => {
    const p = new URL(req.url, redirect_uri).searchParams;
    if (p.get('state') !== state) return res.writeHead(404).end();
    clearTimeout(timer);
    res.end('Done. You can close this tab and go back to the terminal.');
    if (p.get('code')) resolve(p.get('code'));
    else reject(new Error(`Google said: ${p.get('error') ?? 'no code'}`));
  });
});
console.log('Opening Google sign-in. If no page opens, copy this address into your browser:\n');
console.log(`${url}\n`);
if (process.platform === 'win32') {
  spawn('rundll32', ['url.dll,FileProtocolHandler', url], { detached: true, stdio: 'ignore' });
}

let code;
try {
  code = await codePromise;
} finally {
  server.close();
  server.closeAllConnections();
}
const token = await accessToken({
  client_id: client.client_id,
  client_secret: client.client_secret,
  code,
  code_verifier: verifier,
  redirect_uri,
  grant_type: 'authorization_code',
});
if (!token.refresh_token) throw new Error('Google gave no lasting permission. Run this again.');

const about = await driveJson(token.access_token, 'about?fields=user(emailAddress)');
await backupFolder(token.access_token);

for (const [name, value] of [
  ['DRIVE_CLIENT_ID', client.client_id],
  ['DRIVE_CLIENT_SECRET', client.client_secret],
  ['DRIVE_REFRESH_TOKEN', token.refresh_token],
]) {
  execFileSync('gh', ['secret', 'set', name], {
    input: value,
    stdio: ['pipe', 'ignore', 'inherit'],
  });
}
console.log(`Connected ${about.user.emailAddress}. Folder "${FOLDER}" is ready in its Drive.`);
console.log(`Now delete ${path} - it is no longer needed.`);
