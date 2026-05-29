"use client";

import { db, type SwipeEvent } from "./dexie";
import { study } from "./api";
import { getToken } from "./session";

/**
 * Queue a swipe locally and trigger a (best-effort) sync. Safe to call while
 * offline — the event will be retried by `flushSwipes` on the next online tick.
 */
export async function queueSwipe(cardId: string, quality: number): Promise<void> {
  if (typeof window === "undefined") return;
  await db().swipes.add({
    cardId,
    quality,
    clientTs: Date.now(),
    createdAt: Date.now(),
  });
  // Fire-and-forget. We don't await because the caller wants instant UI feedback.
  void flushSwipes();
}

/**
 * Send every queued swipe to the server. Drops them from the local store on
 * a successful 2xx response. Silently retries later on failure.
 */
export async function flushSwipes(): Promise<{ flushed: number; remaining: number }> {
  if (typeof window === "undefined") return { flushed: 0, remaining: 0 };
  if (!navigator.onLine) return { flushed: 0, remaining: await getPendingCount() };
  const token = getToken();
  if (!token) return { flushed: 0, remaining: await getPendingCount() };

  // Pick a bounded batch — large offline sessions could accumulate many events,
  // and the server endpoint caps at 500/request.
  const batch = await db().swipes.orderBy("clientTs").limit(200).toArray();
  if (batch.length === 0) return { flushed: 0, remaining: 0 };

  try {
    await study.swipes(
      token,
      batch.map(({ cardId, quality, clientTs }) => ({ cardId, quality, clientTs }))
    );
    const ids = batch.map((e) => e.id!).filter(Boolean);
    await db().swipes.bulkDelete(ids);
    const remaining = await db().swipes.count();
    // If there were more than 200, recurse to drain the rest.
    if (remaining > 0) return await flushSwipes();
    return { flushed: batch.length, remaining: 0 };
  } catch (e) {
    console.warn("[sync] flush failed, will retry later:", e);
    return { flushed: 0, remaining: batch.length };
  }
}

export async function getPendingCount(): Promise<number> {
  if (typeof window === "undefined") return 0;
  try {
    return await db().swipes.count();
  } catch {
    return 0;
  }
}

/**
 * Hook this up once near app boot (e.g., in AppShell) to retry the queue
 * whenever the device comes back online or the tab regains focus.
 */
let installed = false;
export function installAutoFlush() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  const tick = () => { void flushSwipes(); };
  window.addEventListener("online", tick);
  window.addEventListener("focus", tick);
  // Periodic re-check while the tab is open
  setInterval(tick, 30_000);
  tick();
}
