"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import AppShell from "@/components/AppShell";
import { decks as decksApi, type DeckListItem } from "@/lib/api";
import { getToken } from "@/lib/session";

export default function DiscoverPage() {
  return (
    <AppShell title="Discover">
      <DiscoverInner />
    </AppShell>
  );
}

function DiscoverInner() {
  const [pub, setPub] = useState<DeckListItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const token = getToken();
    if (!token) return;
    try {
      const { public: p } = await decksApi.list(token);
      setPub(p);
    } catch (e: any) {
      setError(e?.message || "Could not load");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  if (loading) return <div style={{ display: "flex", justifyContent: "center", padding: 32 }}><span className="spinner" /></div>;

  return (
    <div className="stack">
      <div className="muted">Public decks made by other students. Tap a deck → "Clone to my library" to start practising with it.</div>
      {error && <div className="card" style={{ color: "var(--danger)" }}>{error}</div>}
      {pub.length === 0 && (
        <div className="card muted" style={{ textAlign: "center", padding: 24 }}>
          <div style={{ fontSize: 28, marginBottom: 6 }}>🌍</div>
          No public decks yet. Be the first — mark a deck as public from its detail page.
        </div>
      )}
      {pub.map((d) => (
        <Link key={d.id} href={`/app/decks/${d.id}`} className="deck-row">
          <div className="deck-thumb">{(d.title || "?")[0].toUpperCase()}</div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <strong>{d.title}</strong>
            <div className="muted" style={{ fontSize: 13 }}>
              {d.cardCount} cards{d.ownerName ? ` · by ${d.ownerName}` : ""}
            </div>
          </div>
          <span style={{ color: "var(--text-dim)" }}>›</span>
        </Link>
      ))}
    </div>
  );
}
