require("dotenv").config();

const required = (key) => {
  const v = process.env[key];
  if (!v) throw new Error(`Missing required env var: ${key}. Copy .env.example to .env and fill it in.`);
  return v;
};
const optional = (key, fallback) => process.env[key] || fallback;
const optionalInt = (key, fallback) => parseInt(optional(key, String(fallback)), 10);

module.exports = {
  port: optionalInt("PORT", 4100),
  nodeEnv: optional("NODE_ENV", "development"),

  webOrigin: optional("WEB_ORIGIN", "http://localhost:3100")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),

  databaseUrl: required("DATABASE_URL"),

  jwtSecret: required("JWT_SECRET"),
  jwtExpiresIn: optional("JWT_EXPIRES_IN", "30d"),

  gemini: {
    apiKey: optional("GEMINI_API_KEY", ""),
    model: optional("GEMINI_MODEL", "gemini-2.5-flash"),
  },

  ai: {
    chunkCharLimit: optionalInt("AI_CHUNK_CHAR_LIMIT", 6000),
    cardsPerChunk: optionalInt("AI_CARDS_PER_CHUNK", 12),
    deckCardCap: optionalInt("AI_DECK_CARD_CAP", 80),
  },

  maxUploadMb: optionalInt("MAX_UPLOAD_MB", 10),
};
