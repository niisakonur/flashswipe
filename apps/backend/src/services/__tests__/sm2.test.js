const { test } = require("node:test");
const assert = require("node:assert/strict");
const { nextReview, MIN_EF, DEFAULT_EF } = require("../sm2");

const BRAND_NEW = { repetitions: 0, easinessFactor: DEFAULT_EF, interval: 0 };

test("brand-new card answered correctly (q=4) waits 1 day", () => {
  const r = nextReview({ quality: 4, ...BRAND_NEW });
  assert.equal(r.repetitions, 1);
  assert.equal(r.interval, 1);
  assert.equal(r.easinessFactor, DEFAULT_EF, "q=4 leaves EF unchanged");
});

test("second correct in a row jumps interval to 6 days", () => {
  const r = nextReview({ quality: 4, repetitions: 1, easinessFactor: DEFAULT_EF, interval: 1 });
  assert.equal(r.repetitions, 2);
  assert.equal(r.interval, 6);
});

test("third+ correct multiplies prev interval by EF", () => {
  const r = nextReview({ quality: 4, repetitions: 2, easinessFactor: DEFAULT_EF, interval: 6 });
  assert.equal(r.repetitions, 3);
  assert.equal(r.interval, Math.round(6 * 2.5)); // 15
});

test("forgotten card (q=2) resets to 1 day and 0 reps", () => {
  const r = nextReview({ quality: 2, repetitions: 5, easinessFactor: 2.8, interval: 30 });
  assert.equal(r.repetitions, 0);
  assert.equal(r.interval, 1);
  // EF still penalised even though we reset reps — repeated forgetting marks the card as "hard"
  assert.ok(r.easinessFactor < 2.8, "EF should drop after a failure");
});

test("perfect recall (q=5) bumps EF by ~0.1", () => {
  const r = nextReview({ quality: 5, repetitions: 1, easinessFactor: 2.5, interval: 1 });
  assert.equal(r.easinessFactor, 2.6); // 2.5 + 0.1
});

test("EF is floored at 1.3 — a chronically failed card can't go below that", () => {
  let p = { repetitions: 0, easinessFactor: 1.31, interval: 1 };
  // Pound it with q=0 a few times
  for (let i = 0; i < 10; i++) {
    p = nextReview({ quality: 0, ...p });
  }
  assert.equal(p.easinessFactor, MIN_EF);
});

test("invalid quality throws", () => {
  assert.throws(() => nextReview({ quality: 7, ...BRAND_NEW }), /quality must be integer 0\.\.5/);
  assert.throws(() => nextReview({ quality: -1, ...BRAND_NEW }), /quality must be integer 0\.\.5/);
  assert.throws(() => nextReview({ quality: 3.5, ...BRAND_NEW }), /quality must be integer 0\.\.5/);
});

test("nextReviewDate is set to the START of the target day (00:00 local)", () => {
  const r = nextReview({ quality: 4, ...BRAND_NEW });
  assert.equal(r.nextReviewDate.getHours(), 0);
  assert.equal(r.nextReviewDate.getMinutes(), 0);
  // It should be tomorrow (or later) at midnight
  const now = new Date();
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  tomorrow.setHours(0, 0, 0, 0);
  assert.equal(r.nextReviewDate.getTime(), tomorrow.getTime());
});
