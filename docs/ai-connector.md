# Using FitCoach with ChatGPT, Claude or Gemini

Built 1 Dec 2026 (owner asked for both ways). App: **Me → Use with ChatGPT, Claude or Gemini** (`/me/ai`).

## 1. Copy your data (any chatbot)
- Button copies plain text of the person's own data: targets, food per day (meal detail for the
  last 7 days), workouts and plan, steps/active kcal/sleep/water, weight (6 months).
- Built on the server by `mcp` → `POST /functions/v1/mcp/export { days: 7 | 30 }` with the
  person's own session (RLS), text from `supabase/functions/_shared/myData.ts` `exportText`.
- Nothing leaves FitCoach until the person pastes it. iPhone Safari: copy uses a ClipboardItem
  promise so it still counts as the tap; if copying is refused the text is shown to copy by hand.

## 2. Connector (ChatGPT and Claude, Model Context Protocol)
- Address to paste: `https://updctclaxbawgtrhtdor.supabase.co/functions/v1/mcp`
- Function `supabase/functions/mcp/index.ts` (stateless Streamable HTTP, JSON replies, `verify_jwt = false` –
  it answers 401 + `WWW-Authenticate: Bearer resource_metadata=…` itself).
- Sign-in: **Supabase Auth OAuth 2.1 server** (beta). The chatbot registers itself (dynamic
  client registration), Supabase sends the person to `https://fitcoach-ten-nu.vercel.app/oauth/consent?authorization_id=…`
  (`src/features/aiApps/ConsentPage.tsx`): log in with the email code if needed, see what the app
  may do, Allow / Cancel. Not allowed for admins, people who haven't finished onboarding, or while
  the admin is "logged in as" someone.
- Tools: `get_profile`, `get_food_log` (≤31 days), `get_workouts` (≤90), `get_activity` (≤90),
  `get_weight_history` (≤730), `log_meal` (today or up to 7 days back, ≤25 per day, saved with
  `source = 'assistant'`, shown as "Added from an AI app (estimate)"), `log_water` (50–2,000 ml).
  No photos, chats, edits or deletes.
- Every read/write uses the person's own token, so RLS decides what is visible. `getUser` is
  checked on every call, so **Disconnect** (Me page → `auth.oauth.revokeGrant`) stops access at once.
- The server sends instructions to the chatbot: estimates, no medical advice, no supplements,
  the trainer's targets and plan come first. Outside chatbots don't have to follow them.

## Switched on (1 Dec 2026)
`supabase/config.toml` `[auth.oauth_server]` enabled = true, authorization_url_path = "/oauth/consent",
allow_dynamic_registration = true, pushed with `npx supabase config push` (the preview showed only
these three settings changing). To switch off: set enabled = false and push again (or Supabase
dashboard → Authentication → OAuth Server). Copy your data keeps working either way.
Check: https://updctclaxbawgtrhtdor.supabase.co/.well-known/oauth-authorization-server/auth/v1

## Tested (1 Dec 2026)
With a real session on the owner's client account: all 7 tools (1–3 s each), wrong inputs refused,
a test meal and 250 ml water written and then removed. 401 + resource metadata without a token.
Screens checked at 375 px with sample data (copy fallback, disconnect, consent page, blocked while
"logged in as"). Full sign-in flow as Claude/ChatGPT do it (after switching on): self-registration → authorize with
PKCE and `resource` → consent page address → approve as the owner's client account → token
(client_id claim) → MCP tools → refresh token → Disconnect → MCP answers 401; test client deleted.
Signed-out visit to the consent page goes to /login and remembers the consent address.
**Not yet tried from inside the real ChatGPT or Claude apps.**

## Second address for apps that look at the domain root (16 Dec 2026)

Meta Muse (and other strict apps) look for sign-in details at
`/.well-known/oauth-protected-resource/functions/v1/mcp` on the supabase.co root, which
Supabase's gateway answers with "No API key found in request". We can't serve files there, so
the connector is also at **https://fitcoach-ten-nu.vercel.app/mcp** (`vercel.json` rewrites
`/mcp` → the function with `?via=web`, plus `/.well-known/oauth-protected-resource[/mcp]`,
`/.well-known/oauth-authorization-server` and `/.well-known/openid-configuration`). With
`via=web` the function names the Vercel address as the resource. Sign-in itself still runs on
Supabase Auth. Use the Vercel address in Muse; the supabase.co address keeps working for
Claude/ChatGPT. Checked 16 Dec: signed-in initialize + tools/list return 200 on both.
