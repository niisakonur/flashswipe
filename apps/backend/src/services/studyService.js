const prisma = require("../db/prisma");
const { nextReview, DEFAULT_EF } = require("./sm2");

/**
 * Returns up to `limit` cards the user should study right now:
 *   1) cards whose next_review_date <= now (overdue / due today), ordered by most-overdue first
 *   2) padded with brand-new cards (no CardProgress row yet) up to `newCardBudget`
 *
 * `deckId` is optional — when null, pulls across all decks the user owns.
 */
async function getStudyQueue(userId, { deckId = null, limit = 30, newCardBudget = 15 } = {}) {
  const now = new Date();

  // 1) Due cards (existing progress).
  const due = await prisma.cardProgress.findMany({
    where: {
      userId,
      nextReviewDate: { lte: now },
      ...(deckId ? { card: { deckId } } : { card: { deck: { ownerId: userId } } }),
    },
    include: { card: { include: { deck: { select: { id: true, title: true } } } } },
    orderBy: { nextReviewDate: "asc" },
    take: limit,
  });

  // 2) Brand-new cards (no progress row yet) to top up.
  const slotsLeft = Math.max(0, limit - due.length);
  let fresh = [];
  if (slotsLeft > 0) {
    fresh = await prisma.flashcard.findMany({
      where: {
        ...(deckId ? { deckId } : { deck: { ownerId: userId } }),
        progress: { none: { userId } },
      },
      include: { deck: { select: { id: true, title: true } } },
      orderBy: [{ deckId: "asc" }, { order: "asc" }],
      take: Math.min(slotsLeft, newCardBudget),
    });
  }

  // Normalise into one shape regardless of source.
  const queue = [
    ...due.map((p) => ({
      card: cardWire(p.card),
      progress: progressWire(p),
      isNew: false,
    })),
    ...fresh.map((c) => ({
      card: cardWire(c),
      progress: {
        repetitions: 0,
        easinessFactor: DEFAULT_EF,
        interval: 0,
        nextReviewDate: now.toISOString(),
        lastReviewedAt: null,
        lastQuality: null,
      },
      isNew: true,
    })),
  ];

  return queue;
}

function cardWire(card) {
  return {
    id: card.id,
    deckId: card.deckId,
    deckTitle: card.deck?.title,
    front: card.front,
    back: card.back,
    hint: card.hint,
    order: card.order,
  };
}

function progressWire(p) {
  return {
    repetitions: p.repetitions,
    easinessFactor: p.easinessFactor,
    interval: p.interval,
    nextReviewDate: p.nextReviewDate?.toISOString?.() || null,
    lastReviewedAt: p.lastReviewedAt?.toISOString?.() || null,
    lastQuality: p.lastQuality,
  };
}

/**
 * Apply a batch of swipe events to the user's progress.
 *
 * Each event is `{cardId, quality, clientTs}`. We sort by clientTs and apply
 * sequentially so that two swipes on the same card in one offline session
 * compose correctly. The clientTs is also stored as `lastReviewedAt` so
 * sub-second re-replays from a flaky client don't reset state to "future".
 *
 * Returns the resulting CardProgress rows so the client can reconcile.
 */
async function applySwipeBatch(userId, events) {
  if (!Array.isArray(events) || events.length === 0) return [];
  // Process oldest-first so replayed batches are deterministic.
  const ordered = [...events].sort((a, b) => a.clientTs - b.clientTs);
  const results = [];

  for (const ev of ordered) {
    const card = await prisma.flashcard.findUnique({
      where: { id: ev.cardId },
      include: { deck: { select: { ownerId: true, isPublic: true } } },
    });
    if (!card) continue;
    // Allow public decks to be studied by anyone, but the *progress* row
    // belongs to the studier, not the deck owner.
    if (!card.deck.isPublic && card.deck.ownerId !== userId) continue;

    const existing = await prisma.cardProgress.findUnique({
      where: { userId_cardId: { userId, cardId: ev.cardId } },
    });

    // If we already have a progress row whose lastReviewedAt is at-or-after this
    // event's clientTs, the client is replaying a stale batch — skip it.
    if (existing?.lastReviewedAt && new Date(ev.clientTs) <= existing.lastReviewedAt) {
      results.push(existing);
      continue;
    }

    const sm2In = {
      quality: ev.quality,
      repetitions: existing?.repetitions ?? 0,
      easinessFactor: existing?.easinessFactor ?? DEFAULT_EF,
      interval: existing?.interval ?? 0,
    };
    const sm2Out = nextReview(sm2In);

    const updated = await prisma.cardProgress.upsert({
      where: { userId_cardId: { userId, cardId: ev.cardId } },
      create: {
        userId,
        cardId: ev.cardId,
        repetitions: sm2Out.repetitions,
        easinessFactor: sm2Out.easinessFactor,
        interval: sm2Out.interval,
        nextReviewDate: sm2Out.nextReviewDate,
        lastReviewedAt: new Date(ev.clientTs),
        lastQuality: ev.quality,
      },
      update: {
        repetitions: sm2Out.repetitions,
        easinessFactor: sm2Out.easinessFactor,
        interval: sm2Out.interval,
        nextReviewDate: sm2Out.nextReviewDate,
        lastReviewedAt: new Date(ev.clientTs),
        lastQuality: ev.quality,
      },
    });
    results.push(updated);
  }
  return results;
}

/**
 * Stats for the dashboard.
 */
async function userStats(userId) {
  const now = new Date();
  const [dueCount, totalProgress, totalCards] = await Promise.all([
    prisma.cardProgress.count({
      where: { userId, nextReviewDate: { lte: now } },
    }),
    prisma.cardProgress.count({ where: { userId } }),
    prisma.flashcard.count({ where: { deck: { ownerId: userId } } }),
  ]);
  // Brand-new (never reviewed) cards in the user's own decks.
  const unseenCount = await prisma.flashcard.count({
    where: { deck: { ownerId: userId }, progress: { none: { userId } } },
  });
  return {
    dueCount,
    unseenCount,
    totalCards,
    studiedCards: totalProgress,
  };
}

module.exports = { getStudyQueue, applySwipeBatch, userStats };
