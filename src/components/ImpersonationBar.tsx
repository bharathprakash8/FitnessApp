import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

import { impersonatedName, isImpersonating, stopImpersonation } from '../lib/impersonation';

/**
 * Shown while the admin is logged in as someone else: a thin strip at the very top. The whole
 * app (ion-app) moves down by the strip's height (design.css, html.impersonating), so the strip
 * never covers a button or a pop-up. Rendered into <body> because ion-app clips fixed children.
 */
export function ImpersonationBar() {
  const [busy, setBusy] = useState(false);
  const on = isImpersonating();

  useEffect(() => {
    document.documentElement.classList.toggle('impersonating', on);
    return () => document.documentElement.classList.remove('impersonating');
  }, [on]);

  if (!on) return null;

  async function back() {
    setBusy(true);
    const ok = await stopImpersonation();
    // Full reload so no screen keeps the other person's data.
    window.location.href = ok ? '/admin' : '/login';
  }

  return createPortal(
    <div className="impersonation-bar" role="status">
      <span className="impersonation-name">
        As <strong>{impersonatedName()}</strong>
      </span>
      <button type="button" disabled={busy} onClick={() => void back()}>
        {busy ? '…' : 'Back to admin'}
      </button>
    </div>,
    document.body,
  );
}
