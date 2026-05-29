/**
 * Mirror of the server-side SM-2 algorithm so the offline client can compute
 * next-review state locally and the user sees an instant response. The server
 * is authoritative — when the client syncs its swipe batch, the server replays
 * the same math and any discrepancy is reconciled in the server's favour.
 *
 * Keep this file in lockstep with apps/backend/src/services/sm2.js.
 */

export const MIN_EF = 1.3;
export const DEFAULT_EF = 2.5;

export type Sm2Input = {
  quality: number; // 0..5
  repetitions: number;
  easinessFactor: number;
  interval: number; // days
};

export type Sm2Output = {
  repetitions: number;
  easinessFactor: number;
  interval: number; // days
  nextReviewDate: Date;
};

export function nextReview({ quality, repetitions, easinessFactor, interval }: Sm2Input): Sm2Output {
  if (!Number.isInteger(quality) || quality < 0 || quality > 5) {
    throw new RangeError(`quality must be integer 0..5, got ${quality}`);
  }
  const q = quality;
  const prevEF = typeof easinessFactor === "number" ? easinessFactor : DEFAULT_EF;
  const prevReps = repetitions || 0;
  const prevInterval = interval || 0;

  let nextReps: number;
  let nextInterval: number;

  if (q >= 3) {
    if (prevReps === 0) nextInterval = 1;
    else if (prevReps === 1) nextInterval = 6;
    else nextInterval = Math.round(prevInterval * prevEF);
    nextReps = prevReps + 1;
  } else {
    nextReps = 0;
    nextInterval = 1;
  }

  let nextEF = prevEF + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02));
  if (nextEF < MIN_EF) nextEF = MIN_EF;
  nextEF = Math.round(nextEF * 100) / 100;

  const d = new Date();
  d.setDate(d.getDate() + nextInterval);
  d.setHours(0, 0, 0, 0);

  return {
    repetitions: nextReps,
    easinessFactor: nextEF,
    interval: nextInterval,
    nextReviewDate: d,
  };
}
