"use client";

import Dexie, { Table } from "dexie";

/**
 * Local-first storage for swipes that haven't been synced to the server yet.
 *
 * The model is intentionally minimal: we don't try to mirror the full server
 * schema offline (decks, cards, progress all live on the server). What we DO
 * persist locally is the queue of unsynced swipe events, because losing those
 * means the user redoes work.
 *
 * When the user studies a card, two things happen in parallel:
 *   1. We compute SM-2 locally for instant UI feedback (the next card appears
 *      without waiting for the network).
 *   2. We append a SwipeEvent to this Dexie store. On the next online tick,
 *      we POST them in batch to /api/study/swipes.
 *
 * Idempotency: each event carries a `clientTs`. The server uses it both to
 * order replays and to discard events older than the row's `lastReviewedAt`,
 * so a duplicate sync is a no-op rather than a corruption.
 */

export type SwipeEvent = {
  id?: number;
  cardId: string;
  quality: number; // 0..5 (in this app: 2 or 4)
  clientTs: number; // Date.now() at swipe time
  createdAt: number; // for debugging / sorting
};

class FlashSwipeDB extends Dexie {
  swipes!: Table<SwipeEvent, number>;

  constructor() {
    super("flashswipe");
    this.version(1).stores({
      // ++id = auto-incrementing primary key
      // cardId, clientTs are indexes (useful for debug + dedup)
      swipes: "++id, cardId, clientTs",
    });
  }
}

let _db: FlashSwipeDB | null = null;
export function db(): FlashSwipeDB {
  if (typeof window === "undefined") {
    // Don't construct on the server — Dexie expects window/IDB.
    throw new Error("Dexie can only be used on the client");
  }
  if (!_db) _db = new FlashSwipeDB();
  return _db;
}
