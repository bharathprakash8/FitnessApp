// Where to go after logging in, when a page sent the person to /login first (the AI connector's
// "Allow FitCoach access" page). Kept for 15 minutes in this tab only; only our own paths.
const KEY = 'fc-after-login';

export function setAfterLogin(path: string) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ path, at: Date.now() }));
  } catch {
    // Private mode: the person lands on their home screen instead.
  }
}

export function clearAfterLogin() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // ignore
  }
}

/** The saved path, or null. The page it leads to calls clearAfterLogin. */
export function afterLoginPath(): string | null {
  try {
    const v = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as {
      path?: unknown;
      at?: unknown;
    } | null;
    if (
      v &&
      typeof v.path === 'string' &&
      v.path.startsWith('/') &&
      !v.path.startsWith('//') &&
      typeof v.at === 'number' &&
      Date.now() - v.at < 15 * 60_000
    ) {
      return v.path;
    }
  } catch {
    // ignore
  }
  return null;
}
