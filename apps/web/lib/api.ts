const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4100";

export type DeckListItem = {
  id: string;
  title: string;
  description: string | null;
  isPublic: boolean;
  source: "manual" | "ai" | "imported";
  ownerId: string;
  ownerName?: string;
  cardCount: number;
  createdAt: string;
  updatedAt: string;
};

export type Card = {
  id: string;
  deckId: string;
  front: string;
  back: string;
  hint: string | null;
  order: number;
};

export type Progress = {
  repetitions: number;
  easinessFactor: number;
  interval: number;
  nextReviewDate: string | null;
  lastReviewedAt: string | null;
  lastQuality: number | null;
};

export type QueueItem = {
  card: { id: string; deckId: string; deckTitle?: string; front: string; back: string; hint: string | null; order: number };
  progress: Progress;
  isNew: boolean;
};

export class ApiError extends Error {
  status: number;
  details?: unknown;
  constructor(message: string, status: number, details?: unknown) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

async function request<T>(path: string, opts: RequestInit & { token?: string | null } = {}): Promise<T> {
  const { token, headers, ...rest } = opts;
  const res = await fetch(`${API_URL}${path}`, {
    ...rest,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(headers || {}),
    },
  });
  const text = await res.text();
  const body = text ? (() => { try { return JSON.parse(text); } catch { return null; } })() : null;
  if (!res.ok) throw new ApiError(body?.error || res.statusText, res.status, body?.details);
  return body as T;
}

export const auth = {
  register: (data: { email: string; password: string; displayName?: string }) =>
    request<{ user: any; token: string }>("/api/auth/register", { method: "POST", body: JSON.stringify(data) }),
  login: (data: { email: string; password: string }) =>
    request<{ user: any; token: string }>("/api/auth/login", { method: "POST", body: JSON.stringify(data) }),
};

export const me = {
  get: (token: string) => request<{ userId: string; dueCount: number; unseenCount: number; totalCards: number; studiedCards: number }>("/api/me", { token }),
};

export const decks = {
  list: (token: string) => request<{ mine: DeckListItem[]; public: DeckListItem[] }>("/api/decks", { token }),
  get: (token: string, id: string) =>
    request<{ deck: DeckListItem & { cards: Card[] } }>(`/api/decks/${encodeURIComponent(id)}`, { token }),
  create: (token: string, data: { title: string; description?: string; isPublic?: boolean; cards?: Array<{ front: string; back: string; hint?: string }> }) =>
    request<{ deck: DeckListItem }>("/api/decks", { method: "POST", token, body: JSON.stringify(data) }),
  update: (token: string, id: string, data: { title?: string; description?: string; isPublic?: boolean }) =>
    request<{ deck: DeckListItem }>(`/api/decks/${id}`, { method: "PATCH", token, body: JSON.stringify(data) }),
  remove: (token: string, id: string) =>
    request<{ ok: boolean }>(`/api/decks/${id}`, { method: "DELETE", token }),
  bulkAddCards: (token: string, id: string, cards: Array<{ front: string; back: string; hint?: string }>) =>
    request<{ added: number }>(`/api/decks/${id}/cards`, { method: "POST", token, body: JSON.stringify({ cards }) }),
  clone: (token: string, id: string) =>
    request<{ deck: DeckListItem }>(`/api/decks/${id}/clone`, { method: "POST", token }),
};

export const cards = {
  remove: (token: string, id: string) => request<{ ok: boolean }>(`/api/cards/${id}`, { method: "DELETE", token }),
};

export const study = {
  queue: (token: string, params: { deckId?: string; limit?: number; newCardBudget?: number } = {}) => {
    const q = new URLSearchParams();
    if (params.deckId) q.set("deckId", params.deckId);
    if (params.limit) q.set("limit", String(params.limit));
    if (params.newCardBudget !== undefined) q.set("newCardBudget", String(params.newCardBudget));
    return request<{ queue: QueueItem[] }>(`/api/study/queue?${q.toString()}`, { token });
  },
  swipes: (token: string, events: Array<{ cardId: string; quality: number; clientTs: number }>) =>
    request<{ applied: number; progress: Array<{ cardId: string; repetitions: number; easinessFactor: number; interval: number; nextReviewDate: string; lastReviewedAt: string }> }>(
      `/api/study/swipes`,
      { method: "POST", token, body: JSON.stringify({ events }) }
    ),
};

export const ai = {
  /** Note: this one uses multipart/form-data, so it builds the request differently. */
  generate: async (token: string, file: File, opts: { title?: string; isPublic?: boolean } = {}) => {
    const fd = new FormData();
    fd.append("file", file);
    if (opts.title) fd.append("title", opts.title);
    if (opts.isPublic !== undefined) fd.append("isPublic", String(opts.isPublic));
    const res = await fetch(`${API_URL}/api/ai/generate`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: fd,
    });
    const text = await res.text();
    const body = text ? (() => { try { return JSON.parse(text); } catch { return null; } })() : null;
    if (!res.ok) throw new ApiError(body?.error || res.statusText, res.status, body?.details);
    return body as { deck: { id: string; title: string; description: string | null; source: string; cardCount: number }; meta: { chunks: number; pageCount: number } };
  },
};

export const API_BASE = API_URL;
