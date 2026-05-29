/**
 * SuperMemo SM-2 algorithm — pure function, no side effects.
 *
 * The student rates how well they recalled a card with a quality score q (0–5):
 *   0 — total blackout
 *   1 — incorrect; the correct one felt familiar once shown
 *   2 — incorrect; the correct one felt easy to recall once shown
 *   3 — correct, but only with serious difficulty
 *   4 — correct, after a moment's hesitation
 *   5 — perfect, instant recall
 *
 * In this app the swipe gesture maps to a coarser scale (2 = "didn't know",
 * 4 = "knew it") which is what most SM-2 implementations in the wild do,
 * because asking a phone user to grade their own memory on a 6-point scale
 * mid-swipe defeats the point of the interaction.
 *
 * For q < 3 the card was effectively forgotten: reset repetitions to 0 and
 * show it again tomorrow. For q >= 3 we extend the interval geometrically
 * by the easiness factor.
 *
 * Reference: Wozniak, P. A. (1990). https://supermemo.guru/wiki/SuperMemo_1.0_(1987)#Algorithm_SM-2
 */

const MIN_EF = 1.3;
const DEFAULT_EF = 2.5;

/**
 * @param {object} args
 * @param {number} args.quality           — q, integer 0..5
 * @param {number} args.repetitions       — current rep streak (0 for new card)
 * @param {number} args.easinessFactor    — current EF (default 2.5 for new card)
 * @param {number} args.interval          — current interval in days (0 for new card)
 * @returns {{repetitions:number, easinessFactor:number, interval:number, nextReviewDate:Date}}
 */
function nextReview({ quality, repetitions, easinessFactor, interval }) {
  if (!Number.isInteger(quality) || quality < 0 || quality > 5) {
    throw new RangeError(`quality must be integer 0..5, got ${quality}`);
  }
  const q = quality;
  const prevEF = typeof easinessFactor === "number" ? easinessFactor : DEFAULT_EF;
  const prevReps = repetitions || 0;
  const prevInterval = interval || 0;

  let nextReps;
  let nextInterval;

  if (q >= 3) {
    if (prevReps === 0) {
      nextInterval = 1;
    } else if (prevReps === 1) {
      nextInterval = 6;
    } else {
      nextInterval = Math.round(prevInterval * prevEF);
    }
    nextReps = prevReps + 1;
  } else {
    nextReps = 0;
    nextInterval = 1;
  }

  // SM-2 EF update: EF' = EF + (0.1 - (5-q)*(0.08 + (5-q)*0.02))
  // For q=5: EF' = EF + 0.10 (gets easier)
  // For q=4: EF' = EF + 0
  // For q=3: EF' = EF - 0.14
  // For q=2: EF' = EF - 0.32
  let nextEF = prevEF + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02));
  if (nextEF < MIN_EF) nextEF = MIN_EF;
  // Round EF to 2 decimal places — keeps DB rows readable, no functional impact.
  nextEF = Math.round(nextEF * 100) / 100;

  const nextReviewDate = addDays(new Date(), nextInterval);

  return {
    repetitions: nextReps,
    easinessFactor: nextEF,
    interval: nextInterval,
    nextReviewDate,
  };
}

function addDays(date, days) {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  // Schedule reviews for the START of the target day (midnight local), so the
  // "due today" query is forgiving of when in the day the user logged in.
  d.setHours(0, 0, 0, 0);
  return d;
}

module.exports = { nextReview, MIN_EF, DEFAULT_EF };
