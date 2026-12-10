// Automated checks for the app's calculations: `npm test`.
// The two older Deno test files (burn and portion planner) run here too through a small
// Deno.test shim, so they can still be run with `npx deno test` as before.
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'scripts/burn_test.ts', 'supabase/functions/_shared/*_test.ts'],
    setupFiles: ['./vitest.setup.ts'],
  },
});
