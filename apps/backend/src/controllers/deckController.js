const { z } = require("zod");
const prisma = require("../db/prisma");

const createDeckSchema = z.object({
  title: z.string().min(1).max(120),
  description: z.string().max(500).optional(),
  isPublic: z.boolean().optional(),
  // For manual create + bulk: cards can be supplied inline.
  cards: z
    .array(
      z.object({
        front: z.string().min(1).max(2000),
        back: z.string().min(1).max(2000),
        hint: z.string().max(500).optional(),
      })
    )
    .max(500)
    .optional(),
});

const bulkAddSchema = z.object({
  cards: z.array(
    z.object({
      front: z.string().min(1).max(2000),
      back: z.string().min(1).max(2000),
      hint: z.string().max(500).optional(),
    })
  ).min(1).max(500),
});

const updateDeckSchema = z.object({
  title: z.string().min(1).max(120).optional(),
  description: z.string().max(500).optional(),
  isPublic: z.boolean().optional(),
});

/** GET /api/decks — my decks (always) + a few featured public ones. */
async function listDecks(req, res, next) {
  try {
    const [mine, publicDecks] = await Promise.all([
      prisma.deck.findMany({
        where: { ownerId: req.userId },
        orderBy: { updatedAt: "desc" },
        include: { _count: { select: { cards: true } } },
      }),
      prisma.deck.findMany({
        where: { isPublic: true, NOT: { ownerId: req.userId } },
        orderBy: { updatedAt: "desc" },
        take: 20,
        include: {
          _count: { select: { cards: true } },
          owner: { select: { displayName: true } },
        },
      }),
    ]);
    res.json({
      mine: mine.map(deckWire),
      public: publicDecks.map(deckWire),
    });
  } catch (e) {
    next(e);
  }
}

/** GET /api/decks/:id — readable if I own it OR it's public. */
async function getDeck(req, res, next) {
  try {
    const deck = await prisma.deck.findUnique({
      where: { id: req.params.id },
      include: {
        cards: { orderBy: { order: "asc" } },
        _count: { select: { cards: true } },
        owner: { select: { id: true, displayName: true } },
      },
    });
    if (!deck) return res.status(404).json({ error: "Deck not found" });
    if (deck.ownerId !== req.userId && !deck.isPublic) {
      return res.status(403).json({ error: "Not your deck" });
    }
    res.json({ deck: { ...deckWire(deck), cards: deck.cards } });
  } catch (e) {
    next(e);
  }
}

/** POST /api/decks — create a new deck, optionally with inline cards. */
async function createDeck(req, res, next) {
  try {
    const body = createDeckSchema.parse(req.body);
    const deck = await prisma.$transaction(async (tx) => {
      const d = await tx.deck.create({
        data: {
          ownerId: req.userId,
          title: body.title,
          description: body.description || null,
          isPublic: body.isPublic || false,
          source: "manual",
        },
      });
      if (body.cards?.length) {
        await tx.flashcard.createMany({
          data: body.cards.map((c, i) => ({
            deckId: d.id,
            front: c.front,
            back: c.back,
            hint: c.hint || null,
            order: i,
          })),
        });
      }
      return tx.deck.findUnique({
        where: { id: d.id },
        include: { _count: { select: { cards: true } } },
      });
    });
    res.status(201).json({ deck: deckWire(deck) });
  } catch (e) {
    if (e.name === "ZodError") return res.status(400).json({ error: "Validation failed", details: e.errors });
    next(e);
  }
}

/** PATCH /api/decks/:id */
async function updateDeck(req, res, next) {
  try {
    const body = updateDeckSchema.parse(req.body);
    const owned = await prisma.deck.findFirst({
      where: { id: req.params.id, ownerId: req.userId },
      select: { id: true },
    });
    if (!owned) return res.status(404).json({ error: "Deck not found" });
    const deck = await prisma.deck.update({
      where: { id: req.params.id },
      data: body,
      include: { _count: { select: { cards: true } } },
    });
    res.json({ deck: deckWire(deck) });
  } catch (e) {
    if (e.name === "ZodError") return res.status(400).json({ error: "Validation failed", details: e.errors });
    next(e);
  }
}

/** DELETE /api/decks/:id */
async function deleteDeck(req, res, next) {
  try {
    const owned = await prisma.deck.findFirst({
      where: { id: req.params.id, ownerId: req.userId },
      select: { id: true },
    });
    if (!owned) return res.status(404).json({ error: "Deck not found" });
    await prisma.deck.delete({ where: { id: req.params.id } });
    res.json({ ok: true });
  } catch (e) {
    next(e);
  }
}

/** POST /api/decks/:id/cards — append cards in bulk. */
async function bulkAddCards(req, res, next) {
  try {
    const body = bulkAddSchema.parse(req.body);
    const owned = await prisma.deck.findFirst({
      where: { id: req.params.id, ownerId: req.userId },
      select: { id: true },
    });
    if (!owned) return res.status(404).json({ error: "Deck not found" });
    const max = await prisma.flashcard.aggregate({
      where: { deckId: req.params.id },
      _max: { order: true },
    });
    const startOrder = (max._max.order ?? -1) + 1;
    await prisma.flashcard.createMany({
      data: body.cards.map((c, i) => ({
        deckId: req.params.id,
        front: c.front,
        back: c.back,
        hint: c.hint || null,
        order: startOrder + i,
      })),
    });
    res.status(201).json({ added: body.cards.length });
  } catch (e) {
    if (e.name === "ZodError") return res.status(400).json({ error: "Validation failed", details: e.errors });
    next(e);
  }
}

/** DELETE /api/cards/:id */
async function deleteCard(req, res, next) {
  try {
    const card = await prisma.flashcard.findUnique({
      where: { id: req.params.id },
      include: { deck: { select: { ownerId: true } } },
    });
    if (!card) return res.status(404).json({ error: "Card not found" });
    if (card.deck.ownerId !== req.userId) return res.status(403).json({ error: "Not your card" });
    await prisma.flashcard.delete({ where: { id: req.params.id } });
    res.json({ ok: true });
  } catch (e) {
    next(e);
  }
}

/** POST /api/decks/:id/clone — copy a public deck into my library. */
async function cloneDeck(req, res, next) {
  try {
    const source = await prisma.deck.findUnique({
      where: { id: req.params.id },
      include: { cards: { orderBy: { order: "asc" } } },
    });
    if (!source) return res.status(404).json({ error: "Deck not found" });
    if (!source.isPublic && source.ownerId !== req.userId) {
      return res.status(403).json({ error: "This deck is not public" });
    }
    const cloned = await prisma.$transaction(async (tx) => {
      const d = await tx.deck.create({
        data: {
          ownerId: req.userId,
          title: source.title,
          description: source.description,
          isPublic: false,
          source: "imported",
        },
      });
      if (source.cards.length) {
        await tx.flashcard.createMany({
          data: source.cards.map((c, i) => ({
            deckId: d.id,
            front: c.front,
            back: c.back,
            hint: c.hint,
            order: i,
          })),
        });
      }
      return tx.deck.findUnique({
        where: { id: d.id },
        include: { _count: { select: { cards: true } } },
      });
    });
    res.status(201).json({ deck: deckWire(cloned) });
  } catch (e) {
    next(e);
  }
}

function deckWire(d) {
  if (!d) return null;
  return {
    id: d.id,
    title: d.title,
    description: d.description,
    isPublic: d.isPublic,
    source: d.source,
    ownerId: d.ownerId,
    ownerName: d.owner?.displayName,
    cardCount: d._count?.cards ?? 0,
    createdAt: d.createdAt,
    updatedAt: d.updatedAt,
  };
}

module.exports = {
  listDecks,
  getDeck,
  createDeck,
  updateDeck,
  deleteDeck,
  bulkAddCards,
  deleteCard,
  cloneDeck,
};
