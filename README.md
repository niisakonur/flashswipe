# FlashSwipe

**Spaced-repetition flashcards with a swipe interface.**
Upload a PDF, get an AI-generated deck. Swipe right on what you knew, left on what you didn't. The SM-2 scheduler decides exactly when you see each card again — built around Ebbinghaus's forgetting curve.

> Portfolio project demonstrating: a from-scratch implementation of the SuperMemo SM-2 algorithm, offline-first architecture with IndexedDB + sync queue, an AI pipeline that turns PDFs into flashcards via Gemini with structured output, and a 60-fps Tinder-style swipe UI in framer-motion.

---

## Architecture

```
┌────────────────────────────────────────────────────────────────────────┐
│                Next.js 14 PWA (mobile-first)                           │
│                                                                        │
│  /          /login  /register                                          │
│  /app       — dashboard (stats, decks)                                 │
│  /app/study — Tinder-style swipe UI · framer-motion · 3-card stack     │
│  /app/create  — manual deck builder                                    │
│  /app/import  — PDF upload → AI                                        │
│  /app/discover — public decks                                          │
│                                                                        │
│  Offline-first layer:                                                  │
│    lib/dexie.ts    IndexedDB: swipe events queue                       │
│    lib/sync.ts     auto-flush on online + focus + 30s timer            │
│    lib/sm2.ts      SAME math as server — instant UI advance, eventual  │
│                    consistency reconciled when the swipe POST lands    │
└────────────────────────┬─────────────────────────┬─────────────────────┘
                         │ REST                    │ multipart (PDF)
                         ▼                         ▼
┌────────────────────────────────────────────────────────────────────────┐
│              Node.js + Express  (JWT-auth, rate-limited)               │
│                                                                        │
│  /api/auth/{register,login}            /api/me                         │
│  /api/decks         (CRUD + clone)     /api/cards/:id                  │
│  /api/study/queue   (due + new)        /api/study/swipes  (bulk apply) │
│  /api/ai/generate   (PDF → cards)                                      │
│                                                                        │
│  services/sm2.js          pure scheduling function (8 unit tests)      │
│  services/studyService.js due-card query + replay-safe swipe batch     │
│  services/pdfService.js   pdf-parse + paragraph-aware chunker          │
│  services/aiService.js    Gemini call with strict JSON responseSchema  │
└──────────────────────────────────┬─────────────────────────────────────┘
                                   │
                                   ▼
                  ┌─────────────────────────────────┐
                  │  PostgreSQL  (Prisma)           │
                  │   User                          │
                  │   Deck                          │
                  │   Flashcard                     │
                  │   CardProgress                  │
                  │     unique(userId, cardId)      │
                  │     index(userId, nextReview)   │
                  └─────────────────────────────────┘
```

### Tech stack

| Layer | Tech |
| --- | --- |
| UI | Next.js 14 (App Router), React 18, framer-motion, custom CSS |
| Offline storage | IndexedDB via Dexie 4 |
| Backend | Node 20, Express, Zod, JWT, bcrypt, helmet, express-rate-limit |
| Database | PostgreSQL 16 + Prisma 5 |
| AI | Gemini Web API (`@google/genai`, `gemini-2.5-flash`), structured JSON output |
| PDF | pdf-parse + paragraph-aware chunker |

---

## The four pillars

### 1. SM-2 algorithm — implemented from scratch

The whole scheduling engine lives in [`apps/backend/src/services/sm2.js`](apps/backend/src/services/sm2.js) (mirrored client-side in [`apps/web/lib/sm2.ts`](apps/web/lib/sm2.ts)) as a **pure function**. No side effects, deterministic, unit-tested.

```js
function nextReview({ quality, repetitions, easinessFactor, interval }) { ... }
//   q ∈ 0..5   →   { repetitions, easinessFactor, interval, nextReviewDate }
```

The swipe gesture maps to a coarse SM-2 grade because asking a phone user to grade their own memory on a 6-point scale mid-swipe defeats the point of the interaction:

| Gesture | SM-2 quality |
| --- | --- |
| Swipe left (didn't know) | `q = 2` — forgotten, reset reps, retry tomorrow, EF -0.32 |
| Swipe right (knew it) | `q = 4` — correct, advance reps, EF unchanged |

Run the tests:

```bash
npm --workspace apps/backend test
```

Eight cases cover the brand-new card path, the second-correct jump-to-6-days rule, EF flooring at 1.3, input validation, and the midnight-of-target-day scheduling normalisation.

### 2. Offline-first sync

The browser runs the same SM-2 math locally so a swipe never blocks on the network. Every swipe is also appended to a Dexie `swipes` table; an auto-flusher posts the queue to `/api/study/swipes` whenever:

- `navigator.onLine` fires `online`
- the tab regains focus
- a 30-second heartbeat ticks

The server endpoint is **idempotent** by design: each event carries a `clientTs`, the server sorts the batch by it, and refuses to apply an event whose timestamp is already ≤ the row's `lastReviewedAt`. Replaying a stuck batch is therefore safe.

The pending-sync count is shown live in the header (`5 pending`) so the user knows their work is queued.

### 3. AI pipeline — PDF → flashcards

```
PDF (multipart upload)
  → pdf-parse extracts plain text
  → chunkText() splits into paragraph-respecting ~6k-char chunks
  → for each chunk: Gemini call with a strict responseSchema
        (no free-form prose, only JSON array of { front, back })
  → dedupe by lowercased front string (chunk boundaries often overlap)
  → bulk-insert as a new Deck (source = "ai")
```

Three details that matter:

* **No prompt injection through cards:** the system instruction is hard-coded server-side, the user only contributes raw text. There's no "chat" surface.
* **Structured outputs:** `responseMimeType: "application/json"` + `responseSchema` makes Gemini return a parseable array, not markdown.
* **Sequential chunks:** we don't `Promise.all` the chunk calls so we stay friendly with the Gemini free-tier QPS limit. For paid tiers it's a one-line change.

### 4. The swipe UI

* `framer-motion` drag on the top card; a 3-card stack underneath gives the visual "deck of cards" feel.
* The top card binds `x` to two overlays — a green "Knew it" gradient that grows in opacity as you drag right, a red "Forgot" one for left.
* Decision threshold is **velocity-aware**: `info.offset.x + info.velocity.x * 0.08 > 110` commits the swipe, otherwise it snaps back. A flick is enough; you don't have to drag halfway across the screen.
* Tap (drag delta < 8px) flips the card front → back so the student can see the answer before committing.

---

## Getting it running locally

### Prerequisites

* Node 20+
* PostgreSQL 16 (Homebrew: `brew install postgresql@16 && brew services start postgresql@16`) — or Docker, the `docker-compose.yml` is included
* A Gemini API key from <https://aistudio.google.com/apikey> (free tier is generous; without it the manual / clone flows still work, only `/api/ai/generate` is gated)

### One-time setup

```bash
git clone https://github.com/niisakonur/flashswipe.git
cd flashswipe
npm install

# Postgres role + db (idempotent)
psql -d postgres -c "CREATE ROLE flashswipe WITH LOGIN PASSWORD 'flashswipe_dev' CREATEDB;"
psql -d postgres -c "CREATE DATABASE flashswipe OWNER flashswipe;"

# Env files
cp apps/backend/.env.example apps/backend/.env
cp apps/web/.env.example     apps/web/.env

# Edit apps/backend/.env:
#   JWT_SECRET=<generate one — see comment in file>
#   GEMINI_API_KEY=<paste from aistudio.google.com/apikey>

npm run db:migrate
```

### Daily dev

```bash
npm run dev:backend   # :4100
npm run dev:web       # :3100   (separate terminal)
```

Open <http://localhost:3100> → register → create a deck (manual) or upload a PDF.

### Tests

```bash
npm --workspace apps/backend test    # SM-2 algorithm unit tests
```

---

## API reference (short)

All `/api` routes except `/health`, `/auth/*` require `Authorization: Bearer <jwt>`.

| Method | Path | Body / Query | Purpose |
| --- | --- | --- | --- |
| POST | `/auth/register` | `{ email, password, displayName? }` | new user |
| POST | `/auth/login` | `{ email, password }` | sign in |
| GET | `/me` | — | `{ dueCount, unseenCount, totalCards, studiedCards }` |
| GET | `/decks` | — | mine + featured public |
| POST | `/decks` | `{ title, description?, isPublic?, cards? }` | manual create (cards inline optional) |
| GET | `/decks/:id` | — | with cards |
| PATCH | `/decks/:id` | `{ title?, description?, isPublic? }` | rename / share |
| DELETE | `/decks/:id` | — | cascades to cards + progress |
| POST | `/decks/:id/cards` | `{ cards: [...] }` | bulk append |
| POST | `/decks/:id/clone` | — | clone a public deck into my library |
| DELETE | `/cards/:id` | — | |
| GET | `/study/queue` | `?deckId=&limit=30&newCardBudget=15` | due + new cards |
| POST | `/study/swipes` | `{ events: [{ cardId, quality, clientTs }] }` | offline-batch upload |
| POST | `/ai/generate` | multipart `file=<pdf>&title=&isPublic=` | PDF → deck, rate-limited 5/min |

---

## Production-readiness notes (intentionally out of scope)

* **Scanned PDFs need OCR.** We skip image-only PDFs cleanly with a 422 — production would integrate Tesseract or Cloud Vision before the chunker.
* **Gemini cost cap.** We cap output at 80 cards per deck. Production wants a per-user monthly token budget and rotating-key middleware.
* **Public deck spam.** Anyone can flag `isPublic: true`. Production would need moderation, deduplication, and report-flagging.
* **Server-side conflict resolution.** Today the server overwrites on replay; multi-device editing of the *same card by the same user* in a short window would need vector clocks or "last write wins by clientTs" (we have the second already).
* **Encryption at rest for OAuth tokens** — N/A here, we don't store third-party tokens. If we ever add Google Drive imports etc., envelope encryption with KMS.

---

## Repo layout

```
flashswipe/
├── docker-compose.yml         # optional Postgres on host port 5434
├── package.json               # workspaces: apps/*
├── apps/
│   ├── backend/
│   │   ├── prisma/schema.prisma
│   │   └── src/
│   │       ├── index.js
│   │       ├── config/env.js
│   │       ├── db/prisma.js
│   │       ├── routes/index.js
│   │       ├── controllers/   # auth, deck, study, ai
│   │       ├── services/
│   │       │   ├── sm2.js                # ⭐ pure algorithm
│   │       │   ├── __tests__/sm2.test.js # 8 unit tests
│   │       │   ├── studyService.js       # due-queue + swipe batch apply
│   │       │   ├── pdfService.js         # parse + paragraph-aware chunker
│   │       │   ├── aiService.js          # Gemini structured output
│   │       │   └── authService.js
│   │       └── middleware/    # auth, errorHandler
│   └── web/
│       ├── app/
│       │   ├── page.tsx              # landing
│       │   ├── login/ register/
│       │   ├── app/page.tsx          # dashboard
│       │   ├── app/study/page.tsx    # ⭐ swipe UI
│       │   ├── app/decks/[id]/
│       │   ├── app/create/
│       │   ├── app/import/           # AI / PDF upload
│       │   └── app/discover/
│       ├── components/AppShell.tsx   # auth gate, nav, sync indicator
│       ├── lib/
│       │   ├── api.ts                # typed fetch wrapper
│       │   ├── session.ts            # localStorage JWT
│       │   ├── sm2.ts                # ⭐ same math, client-side
│       │   ├── dexie.ts              # IndexedDB schema
│       │   └── sync.ts               # offline queue + auto-flush
│       ├── public/manifest.json icon.svg
│       └── styles/globals.css
```
