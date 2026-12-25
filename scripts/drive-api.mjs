// Small Google Drive helpers shared by drive-upload.mjs and connect-drive.mjs.
export const FOLDER = 'FitCoach backups';

/** Swap a refresh token or sign-in code for an access token. */
export async function accessToken(fields) {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams(fields),
  });
  const body = await res.json().catch(() => ({}));
  // Only Google's error name is shown, never the values that were sent.
  if (!res.ok) throw new Error(`Google sign-in failed: ${body.error ?? `HTTP ${res.status}`}`);
  return body;
}

export async function driveJson(token, path, init = {}) {
  const res = await fetch(`https://www.googleapis.com/drive/v3/${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  });
  const text = await res.text();
  const body = text ? JSON.parse(text) : {};
  if (!res.ok) throw new Error(`Google Drive: ${body.error?.message ?? `HTTP ${res.status}`}`);
  return body;
}

/** Id of the backup folder this app made (created if it is missing). */
export async function backupFolder(token) {
  const mimeType = 'application/vnd.google-apps.folder';
  const q = `name = '${FOLDER}' and mimeType = '${mimeType}' and trashed = false`;
  const found = await driveJson(
    token,
    `files?${new URLSearchParams({ q, fields: 'files(id)', orderBy: 'createdTime' })}`,
  );
  if (found.files[0]) return found.files[0].id;
  const made = await driveJson(token, 'files?fields=id', {
    method: 'POST',
    body: JSON.stringify({ name: FOLDER, mimeType }),
  });
  return made.id;
}
