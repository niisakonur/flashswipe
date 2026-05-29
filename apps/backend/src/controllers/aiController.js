const multer = require("multer");
const { z } = require("zod");
const env = require("../config/env");
const prisma = require("../db/prisma");
const pdfService = require("../services/pdfService");
const aiService = require("../services/aiService");

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.maxUploadMb * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype === "application/pdf") cb(null, true);
    else cb(new Error("Only PDF uploads are supported"));
  },
});

const metaSchema = z.object({
  title: z.string().min(1).max(120).optional(),
  isPublic: z.coerce.boolean().optional(),
});

/**
 * POST /api/ai/generate
 * multipart/form-data:
 *   file=<pdf>
 *   title=<optional deck title; defaults to the file's basename>
 *   isPublic=<true|false>
 *
 * Pipeline: PDF buffer → pdf-parse → chunkText → many Gemini calls → dedupe →
 * create Deck (source=ai) + bulk Flashcard insert → return the new deck.
 */
async function generateFromPdf(req, res, next) {
  try {
    if (!req.file) return res.status(400).json({ error: "Missing PDF file (field name: 'file')" });
    if (!env.gemini.apiKey) {
      return res.status(500).json({
        error: "Gemini API key not configured on server. See apps/backend/.env.example.",
      });
    }
    const meta = metaSchema.parse(req.body);

    // 1) Extract text
    const { text, pageCount } = await pdfService.extractText(req.file.buffer);
    if (text.trim().length < 200) {
      return res
        .status(422)
        .json({ error: "Couldn't extract enough text from this PDF. Is it scanned (image-only)?" });
    }

    // 2) Chunk
    const chunks = pdfService.chunkText(text, env.ai.chunkCharLimit);
    if (chunks.length === 0) {
      return res.status(422).json({ error: "PDF parsed but produced no usable text chunks." });
    }

    // 3) Generate
    const cards = await aiService.generateCardsFromChunks(chunks, {
      cardsPerChunk: env.ai.cardsPerChunk,
      deckCardCap: env.ai.deckCardCap,
    });
    if (cards.length === 0) {
      return res.status(502).json({ error: "Gemini didn't return any usable flashcards. Try a different PDF." });
    }

    // 4) Persist
    const fallbackTitle =
      meta.title?.trim() ||
      (req.file.originalname ? req.file.originalname.replace(/\.[Pp][Dd][Ff]$/, "") : "Untitled deck");

    const deck = await prisma.$transaction(async (tx) => {
      const d = await tx.deck.create({
        data: {
          ownerId: req.userId,
          title: fallbackTitle,
          description: `Generated from PDF · ${pageCount} pages · ${cards.length} cards`,
          isPublic: meta.isPublic || false,
          source: "ai",
        },
      });
      await tx.flashcard.createMany({
        data: cards.map((c, i) => ({
          deckId: d.id,
          front: c.front,
          back: c.back,
          order: i,
        })),
      });
      return tx.deck.findUnique({
        where: { id: d.id },
        include: { _count: { select: { cards: true } } },
      });
    });

    res.status(201).json({
      deck: {
        id: deck.id,
        title: deck.title,
        description: deck.description,
        source: deck.source,
        cardCount: deck._count.cards,
      },
      meta: { chunks: chunks.length, pageCount },
    });
  } catch (e) {
    if (e.name === "ZodError") return res.status(400).json({ error: "Validation failed", details: e.errors });
    if (e instanceof multer.MulterError) return res.status(400).json({ error: e.message });
    next(e);
  }
}

module.exports = { generateFromPdf, upload };
