"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import AppShell from "@/components/AppShell";
import { decks as decksApi, me as meApi, type DeckListItem } from "@/lib/api";
import { getToken, getUser } from "@/lib/session";

export default function DashboardPage() {
  return (
    <AppShell title="Home">
      <DashboardInner />
    </AppShell>
  );
}

function DashboardInner() {
  const [stats, setStats] = useState<{ dueCount: number; unseenCount: number; totalCards: number; studiedCards: number } | null>(null);
  const [mine, setMine] = useState<DeckListItem[]>([]);
  const [pub, setPub] = useState<DeckListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const token = getToken();
    if (!token) return;
    try {
      const [m, d] = await Promise.all([meApi.get(token), decksApi.list(token)]);
      setStats({ dueCount: m.dueCount, unseenCount: m.unseenCount, totalCards: m.totalCards, studiedCards: m.studiedCards });
      setMine(d.mine);
      setPub(d.public);
    } catch (e: any) {
      setError(e?.message || "Could not load dashboard");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  if (loading) return <div style={{ display: "flex", justifyContent: "center", padding: 32 }}><span className="spinner" /></div>;
  if (error) return <div className="card" style={{ color: "var(--danger)" }}>{error}</div>;

  const user = getUser<{ displayName?: string; email: string }>();
  const greet = user?.displayName || user?.email?.split("@")[0] || "there";

  return (
    <div className="stack">
      <div className="stack-sm">
        <div className="muted">Hi {greet} 👋</div>
        <div className="h1">Ready to study?</div>
      </div>

      <div className="row" style={{ gap: 12 }}>
        <div className="stat-card">
          <div className="num">{stats?.dueCount ?? 0}</div>
          <div className="lbl">Due now</div>
        </div>
        <div className="stat-card">
          <div className="num">{stats?.unseenCount ?? 0}</div>
          <div className="lbl">New</div>
        </div>
        <div className="stat-card">
          <div className="num">{stats?.studiedCards ?? 0}</div>
          <div className="lbl">Studied</div>
        </div>
      </div>

      <Link href="/app/study" className="btn btn-primary btn-block" style={{ marginTop: 4 }}>
        🃏 Study {stats && stats.dueCount + stats.unseenCount > 0 ? `(${stats.dueCount + stats.unseenCount})` : ""}
      </Link>

      <section className="stack-sm" style={{ marginTop: 16 }}>
        <div className="row-between">
          <div className="h2">Your decks</div>
          <Link href="/app/create" className="badge cyan">+ New</Link>
        </div>
        {mine.length === 0 && (
          <div className="card muted" style={{ textAlign: "center", padding: 24 }}>
            <div style={{ fontSize: 28, marginBottom: 6 }}>📭</div>
            Hiç destenin yok. <Link href="/app/import" className="gradient-text">Bir PDF yükle</Link>, AI senin için kartları üretsin.
          </div>
        )}
        {mine.map((d) => <DeckRow key={d.id} deck={d} />)}
      </section>

      {pub.length > 0 && (
        <section className="stack-sm" style={{ marginTop: 16 }}>
          <div className="row-between">
            <div className="h2">Discover public decks</div>
            <Link href="/app/discover" className="badge">See all</Link>
          </div>
          {pub.slice(0, 3).map((d) => <DeckRow key={d.id} deck={d} />)}
        </section>
      )}
    </div>
  );
}

function DeckRow({ deck }: { deck: DeckListItem }) {
  const initial = (deck.title || "?")[0]?.toUpperCase() || "?";
  return (
    <Link href={`/app/decks/${deck.id}`} className="deck-row">
      <div className="deck-thumb">{initial}</div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="row" style={{ gap: 6 }}>
          <strong style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{deck.title}</strong>
          {deck.source === "ai" && <span className="badge purple">AI</span>}
        </div>
        <div className="muted" style={{ fontSize: 13 }}>
          {deck.cardCount} cards
          {deck.ownerName ? ` · by ${deck.ownerName}` : ""}
        </div>
      </div>
      <span style={{ color: "var(--text-dim)" }}>›</span>
    </Link>
  );
}
