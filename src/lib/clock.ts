import { useState, useSyncExternalStore } from 'react';
import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';

import { todayIn } from './dates';

/**
 * A shared clock for screens that show "today", the greeting or "x hours ago".
 *
 * Ionic keeps pages alive and the phone keeps the app open in the background,
 * so a value worked out once when the screen first drew goes stale: opened in the
 * morning, Today still said "Good evening" and showed yesterday's meals.
 * Components that call `useClock()` re-draw every minute and as soon as the app
 * comes back to the front, so `todayIn()` and `new Date()` are fresh again.
 */

let minute = Math.floor(Date.now() / 60_000);
const listeners = new Set<() => void>();
let started = false;

function check() {
  const m = Math.floor(Date.now() / 60_000);
  if (m === minute) return;
  minute = m;
  for (const fn of listeners) fn();
}

function start() {
  if (started) return;
  started = true;
  setInterval(check, 15_000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') check();
  });
  window.addEventListener('focus', check);
  window.addEventListener('pageshow', check);
  if (Capacitor.isNativePlatform()) void App.addListener('resume', check);
}

function subscribe(fn: () => void) {
  start();
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

const snapshot = () => minute;

/** Current minute (ms / 60 000). Calling it makes the component re-draw when time moves on. */
export function useClock(): number {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

/** Today's date (YYYY-MM-DD) in the time zone, kept fresh across midnight and app resume. */
export function useToday(timeZone?: string | null): string {
  useClock();
  return todayIn(timeZone ?? undefined);
}

/**
 * A day picker's selected day that follows "today": if the person was looking at
 * today when the date changed, it moves on to the new today.
 */
export function useFollowingDay(today: string): [string, (d: string) => void] {
  const [day, setDay] = useState(today);
  const [seen, setSeen] = useState(today);
  if (seen !== today) {
    setSeen(today);
    if (day === seen) setDay(today);
  }
  return [day, setDay];
}
