const express = require("express");
const rateLimit = require("express-rate-limit");
const { requireUser } = require("../middleware/auth");

const authController = require("../controllers/authController");
const deckController = require("../controllers/deckController");
const studyController = require("../controllers/studyController");
const aiController = require("../controllers/aiController");

const router = express.Router();

router.get("/health", (_req, res) => res.json({ ok: true, ts: Date.now() }));

// Auth
router.post("/auth/register", authController.register);
router.post("/auth/login", authController.login);

// Logged-in user data
router.get("/me", requireUser, studyController.getMe);

// Decks
router.get("/decks", requireUser, deckController.listDecks);
router.post("/decks", requireUser, deckController.createDeck);
router.get("/decks/:id", requireUser, deckController.getDeck);
router.patch("/decks/:id", requireUser, deckController.updateDeck);
router.delete("/decks/:id", requireUser, deckController.deleteDeck);
router.post("/decks/:id/cards", requireUser, deckController.bulkAddCards);
router.post("/decks/:id/clone", requireUser, deckController.cloneDeck);

// Cards
router.delete("/cards/:id", requireUser, deckController.deleteCard);

// Study
router.get("/study/queue", requireUser, studyController.getQueue);
router.post("/study/swipes", requireUser, studyController.postSwipes);

// AI — heavier, so we rate-limit it
const aiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many AI requests, slow down a moment." },
});
router.post("/ai/generate", requireUser, aiLimiter, aiController.upload.single("file"), aiController.generateFromPdf);

module.exports = router;
