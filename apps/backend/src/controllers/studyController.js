const { z } = require("zod");
const studyService = require("../services/studyService");

const queueQuerySchema = z.object({
  deckId: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  newCardBudget: z.coerce.number().int().min(0).max(50).optional(),
});

const swipeBatchSchema = z.object({
  events: z
    .array(
      z.object({
        cardId: z.string().uuid(),
        quality: z.number().int().min(0).max(5),
        // ms since epoch on the client (Date.now())
        clientTs: z.number().int().positive(),
      })
    )
    .max(500),
});

async function getQueue(req, res, next) {
  try {
    const q = queueQuerySchema.parse(req.query);
    const queue = await studyService.getStudyQueue(req.userId, q);
    res.json({ queue });
  } catch (e) {
    if (e.name === "ZodError") return res.status(400).json({ error: "Validation failed", details: e.errors });
    next(e);
  }
}

async function postSwipes(req, res, next) {
  try {
    const body = swipeBatchSchema.parse(req.body);
    const results = await studyService.applySwipeBatch(req.userId, body.events);
    res.json({
      applied: results.length,
      progress: results.map((p) => ({
        cardId: p.cardId,
        repetitions: p.repetitions,
        easinessFactor: p.easinessFactor,
        interval: p.interval,
        nextReviewDate: p.nextReviewDate,
        lastReviewedAt: p.lastReviewedAt,
      })),
    });
  } catch (e) {
    if (e.name === "ZodError") return res.status(400).json({ error: "Validation failed", details: e.errors });
    next(e);
  }
}

async function getMe(req, res, next) {
  try {
    const stats = await studyService.userStats(req.userId);
    res.json({ userId: req.userId, ...stats });
  } catch (e) {
    next(e);
  }
}

module.exports = { getQueue, postSwipes, getMe };
