// Lets test files written for Deno (Deno.test) run under Vitest unchanged.
import { test } from 'vitest';

const g = globalThis as unknown as { Deno?: { test?: unknown } };
if (!g.Deno) g.Deno = {};
if (!g.Deno.test) {
  g.Deno.test = (name: string, fn: () => unknown) => test(name, fn);
}
