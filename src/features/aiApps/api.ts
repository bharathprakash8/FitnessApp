// "Use with ChatGPT, Claude or Gemini": the copy-paste text and connected AI apps.
import { FunctionsHttpError } from '@supabase/supabase-js';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { supabase } from '../../lib/supabase';

/** The connector address people paste into ChatGPT or Claude. */
export const CONNECTOR_URL = `${import.meta.env.VITE_SUPABASE_URL as string}/functions/v1/mcp`;

/** Plain text of the person's own data (server-built, read with their own session). */
export async function fetchExportText(days: 7 | 30): Promise<string> {
  const { data, error } = await supabase.functions.invoke('mcp/export', { body: { days } });
  if (error) {
    const payload =
      error instanceof FunctionsHttpError ? await error.context.json().catch(() => null) : null;
    throw new Error(payload?.error?.message ?? 'Could not get your data. Please try again.');
  }
  return (data as { data: { text: string } }).data.text;
}

/**
 * Copy text that is still being fetched. Safari only allows copying inside the tap itself,
 * so the fetch is handed to the clipboard as a promise; elsewhere copy once it arrives.
 */
export async function copyWhenReady(text: Promise<string>): Promise<string> {
  if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
    try {
      await navigator.clipboard.write([
        new ClipboardItem({
          'text/plain': text.then((t) => new Blob([t], { type: 'text/plain' })),
        }),
      ]);
      return await text;
    } catch {
      // fall through: try plain text below
    }
  }
  const value = await text;
  await navigator.clipboard.writeText(value);
  return value;
}

export interface ConnectedApp {
  clientId: string;
  name: string;
  since: string;
}

/** AI apps this person has connected (Supabase OAuth grants). null = connector switched off. */
export function useConnectedApps() {
  return useQuery({
    queryKey: ['ai-apps'],
    queryFn: async (): Promise<ConnectedApp[] | null> => {
      const { data, error } = await supabase.auth.oauth.listGrants();
      if (error) {
        // The OAuth server is switched off in Supabase: say so instead of showing an error.
        if (error.code === 'feature_disabled' || /disabled/i.test(error.message)) return null;
        throw error;
      }
      return (data ?? []).map((g) => ({
        clientId: g.client.id,
        name: g.client.name || 'AI app',
        since: g.granted_at,
      }));
    },
  });
}

export function useDisconnectApp() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (clientId: string) => {
      const { error } = await supabase.auth.oauth.revokeGrant({ clientId });
      if (error) throw error;
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['ai-apps'] }),
  });
}
