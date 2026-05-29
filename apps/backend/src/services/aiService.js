const env = require("../config/env");

/**
 * Lazy-loaded Gemini SDK. `@google/genai` is ESM-only as of v0.7; we use
 * dynamic import so the CommonJS backend can still consume it.
 */
let _genaiClient = null;
async function getClient() {
  if (_genaiClient) return _genaiClient;
  if (!env.gemini.apiKey) {
    const e = new Error(
      "Gemini API key not configured. Get one at https://aistudio.google.com/apikey and set GEMINI_API_KEY in apps/backend/.env"
    );
    e.status = 500;
    throw e;
  }
  const { GoogleGenAI } = await import("@google/genai");
  _genaiClient = new GoogleGenAI({ apiKey: env.gemini.apiKey });
  return _genaiClient;
}

const SYSTEM_INSTRUCTION = `You are a study coach extracting flashcards from a student's lecture notes or textbook.

Rules — apply ALL of them:
1. Each card must be self-contained — readable without context from neighbouring cards.
2. The "front" is a tight question or cue (≤ 18 words). Phrase it so the answer is a single fact, definition, or short concept.
3. The "back" is the answer (≤ 35 words). Use the original language of the source text (if the text is Turkish, write the cards in Turkish; if English, English).
4. Skip filler: chapter intros, "as we saw above", page-numbering, table-of-contents lines.
5. Prefer specific facts (dates, definitions, formulas, named relationships) over vague summaries.
6. Do NOT invent information that isn't in the text. If a section is too vague to flashcard, return fewer cards rather than fabricating.

Output ONLY a JSON array. No prose, no markdown fences. Example: [{"front":"...","back":"..."}]`;

const FLASHCARD_SCHEMA = {
  type: "ARRAY",
  description: "Flashcards extracted from the provided text",
  items: {
    type: "OBJECT",
    properties: {
      front: { type: "STRING", description: "Question or cue, ≤18 words" },
      back: { type: "STRING", description: "Answer or short explanation, ≤35 words" },
    },
    required: ["front", "back"],
  },
};

/**
 * Send one chunk to Gemini and parse a flashcards JSON array out.
 * Returns [] (never throws) on transient errors so a single failing chunk
 * doesn't kill the whole pipeline.
 */
async function generateCardsFromChunk(chunk, cardsPerChunk) {
  try {
    const ai = await getClient();
    const userPrompt = `Source text:\n---\n${chunk}\n---\n\nReturn up to ${cardsPerChunk} flashcards as a JSON array following the schema.`;
    const response = await ai.models.generateContent({
      model: env.gemini.model,
      contents: userPrompt,
      config: {
        systemInstruction: SYSTEM_INSTRUCTION,
        responseMimeType: "application/json",
        responseSchema: FLASHCARD_SCHEMA,
        temperature: 0.4,
      },
    });
    const text = response.text || "";
    const parsed = JSON.parse(text);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((c) => c && typeof c.front === "string" && typeof c.back === "string")
      .map((c) => ({ front: c.front.trim(), back: c.back.trim() }))
      .filter((c) => c.front.length > 0 && c.back.length > 0);
  } catch (e) {
    console.warn("[ai] chunk failed:", e.message);
    return [];
  }
}

/**
 * Run the whole pipeline: chunked text → many Gemini calls → deduplicated card list.
 *
 * Chunks are processed sequentially (not in parallel) to stay friendly with the
 * Gemini free-tier QPS limit. For paid tiers `Promise.all` would be faster.
 */
async function generateCardsFromChunks(chunks, { cardsPerChunk, deckCardCap }) {
  const all = [];
  for (const chunk of chunks) {
    if (all.length >= deckCardCap) break;
    const cards = await generateCardsFromChunk(chunk, cardsPerChunk);
    all.push(...cards);
  }
  // Dedupe by front (case-insensitive trimmed) — chunked summaries often
  // produce overlapping cards near the chunk boundaries.
  const seen = new Set();
  const unique = [];
  for (const c of all) {
    const key = c.front.toLowerCase().replace(/\s+/g, " ");
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(c);
    if (unique.length >= deckCardCap) break;
  }
  return unique;
}

module.exports = { generateCardsFromChunks, generateCardsFromChunk };
