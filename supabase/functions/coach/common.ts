// Shared bits of the coach function.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { sendToUsers } from '../_shared/fcm.ts';

export type Db = SupabaseClient;
export const IST = 'Asia/Kolkata';
export const COACH_EMAIL = 'ai.coach@fitcoach.app';

export const push = (
  db: Db,
  ids: string[],
  title: string,
  body: string,
  url: string,
  tag: string,
) =>
  sendToUsers(db, ids, { title, body: body.slice(0, 180), url, tag }).catch((e) =>
    console.error('push failed', e instanceof Error ? e.message : String(e)),
  );
