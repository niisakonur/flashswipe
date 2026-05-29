"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import AppShell from "@/components/AppShell";
import { decks } from "@/lib/api";
import { getToken } from "@/lib/session";

type Draft = { front: string; back: string; hint?: string };

export default function CreatePage() {
  return (
    <AppShell title="Create deck">
      <CreateInner />
    </AppShell>
  );
}

function CreateInner() {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [isPublic, setIsPublic] = useState(false);
  const [rows, setRows] = useState<Draft[]>([{ front: "", back: "" }, { front: "", back: "" }, { front: "", back: "" }]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function updateRow(i: number, patch: Partial<Draft>) {
    setRows((rs) => rs.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));
  }
  function addRow() { setRows((rs) => [...rs, { front: "", back: "" }]); }
  function removeRow(i: number) { setRows((rs) => rs.filter((_, idx) => idx !== i)); }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const token = getToken();
    if (!token) return;
    const cards = rows
      .map((r) => ({ front: r.front.trim(), back: r.back.trim() }))
      .filter((r) => r.front.length > 0 && r.back.length > 0);
    if (!title.trim()) return setError("Give your deck a title.");
    if (cards.length === 0) return setError("Add at least one card with both front and back filled in.");
    setSubmitting(true);
    try {
      const { deck } = await decks.create(token, {
        title: title.trim(),
        description: description.trim() || undefined,
        isPublic,
        cards,
      });
      router.push(`/app/decks/${deck.id}`);
    } catch (e: any) {
      setError(e?.message || "Could not create deck");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={submit} className="stack">
      <input className="input" placeholder="Deck title (e.g. JavaScript Vize)" value={title} onChange={(e) => setTitle(e.target.value)} />
      <input className="input" placeholder="Description (optional)" value={description} onChange={(e) => setDescription(e.target.value)} />
      <label className="row" style={{ gap: 8 }}>
        <input type="checkbox" checked={isPublic} onChange={(e) => setIsPublic(e.target.checked)} />
        <span>Make this deck public so others can study it</span>
      </label>

      <div className="h2" style={{ marginTop: 4 }}>Cards</div>
      {rows.map((r, i) => (
        <div key={i} className="card stack-sm">
          <div className="row-between">
            <span className="label">Card {i + 1}</span>
            {rows.length > 1 && (
              <button type="button" className="btn btn-ghost" style={{ padding: "4px 8px", fontSize: 12 }} onClick={() => removeRow(i)}>Remove</button>
            )}
          </div>
          <input className="input" placeholder="Front (question / cue)" value={r.front} onChange={(e) => updateRow(i, { front: e.target.value })} />
          <textarea className="input" placeholder="Back (answer / explanation)" rows={3} value={r.back} onChange={(e) => updateRow(i, { back: e.target.value })} />
        </div>
      ))}
      <button type="button" className="btn btn-ghost btn-block" onClick={addRow}>+ Add another card</button>

      {error && <div style={{ color: "var(--danger)" }}>{error}</div>}
      <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>
        {submitting ? "Creating…" : "Create deck"}
      </button>
    </form>
  );
}
