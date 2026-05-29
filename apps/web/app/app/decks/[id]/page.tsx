"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import AppShell from "@/components/AppShell";
import { decks as decksApi, cards as cardsApi, type Card, type DeckListItem } from "@/lib/api";
import { getToken, getUser } from "@/lib/session";

export default function DeckDetailPage() {
  return (
    <AppShell title="Deck">
      <DeckDetailInner />
    </AppShell>
  );
}

function DeckDetailInner() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const id = params?.id;
  const [deck, setDeck] = useState<(DeckListItem & { cards: Card[] }) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [confirming, setConfirming] = useState(false);

  const load = useCallback(async () => {
    const token = getToken();
    if (!token || !id) return;
    try {
      const { deck } = await decksApi.get(token, id);
      setDeck(deck);
    } catch (e: any) {
      setError(e?.message || "Could not load deck");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  async function removeCard(cardId: string) {
    const token = getToken();
    if (!token) return;
    await cardsApi.remove(token, cardId);
    setDeck((d) => d ? { ...d, cards: d.cards.filter((c) => c.id !== cardId), cardCount: d.cardCount - 1 } : d);
  }

  async function removeDeck() {
    const token = getToken();
    if (!token || !id) return;
    await decksApi.remove(token, id);
    router.replace("/app");
  }

  async function togglePublic() {
    const token = getToken();
    if (!token || !id || !deck) return;
    const next = !deck.isPublic;
    const { deck: updated } = await decksApi.update(token, id, { isPublic: next });
    setDeck((d) => d ? { ...d, ...updated } : d);
  }

  if (loading) return <div style={{ display: "flex", justifyContent: "center", padding: 32 }}><span className="spinner" /></div>;
  if (error || !deck) return <div className="card" style={{ color: "var(--danger)" }}>{error || "Deck not found"}</div>;

  const myId = getUser<{ id: string }>()?.id;
  const isMine = deck.ownerId === myId;

  return (
    <div className="stack">
      <div className="stack-sm">
        <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
          <span className="h1" style={{ fontSize: 24 }}>{deck.title}</span>
          {deck.source === "ai" && <span className="badge purple">AI</span>}
          {deck.isPublic && <span className="badge green">Public</span>}
          {!isMine && <span className="badge cyan">Shared</span>}
        </div>
        {deck.description && <div className="muted">{deck.description}</div>}
        <div className="muted" style={{ fontSize: 13 }}>{deck.cardCount} cards</div>
      </div>

      <Link href={`/app/study?deckId=${deck.id}`} className="btn btn-primary btn-block">
        🃏 Study this deck
      </Link>

      {isMine && (
        <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
          <button className="btn" onClick={togglePublic}>{deck.isPublic ? "Make private" : "Make public"}</button>
          {confirming ? (
            <>
              <button className="btn btn-danger" onClick={removeDeck}>Yes, delete</button>
              <button className="btn btn-ghost" onClick={() => setConfirming(false)}>Cancel</button>
            </>
          ) : (
            <button className="btn btn-ghost" onClick={() => setConfirming(true)}>Delete deck</button>
          )}
        </div>
      )}

      {!isMine && (
        <button
          className="btn"
          onClick={async () => {
            const token = getToken();
            if (!token) return;
            const { deck: cloned } = await decksApi.clone(token, deck.id);
            router.push(`/app/decks/${cloned.id}`);
          }}
        >
          📋 Clone to my library
        </button>
      )}

      <section className="stack-sm" style={{ marginTop: 16 }}>
        <div className="h2">Cards</div>
        {deck.cards.length === 0 && <div className="muted">No cards yet.</div>}
        {deck.cards.map((c) => (
          <div key={c.id} className="card">
            <div className="row-between">
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 600 }}>{c.front}</div>
                <div className="muted" style={{ marginTop: 6, fontSize: 14 }}>{c.back}</div>
              </div>
              {isMine && (
                <button
                  className="btn btn-ghost"
                  style={{ padding: "6px 10px", fontSize: 12 }}
                  onClick={() => removeCard(c.id)}
                >
                  Delete
                </button>
              )}
            </div>
          </div>
        ))}
      </section>
    </div>
  );
}
