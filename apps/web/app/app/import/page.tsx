"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import AppShell from "@/components/AppShell";
import { ai } from "@/lib/api";
import { getToken } from "@/lib/session";

export default function ImportPage() {
  return (
    <AppShell title="AI import">
      <ImportInner />
    </AppShell>
  );
}

function ImportInner() {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [isPublic, setIsPublic] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0] || null;
    setFile(f);
    if (f && !title) setTitle(f.name.replace(/\.pdf$/i, ""));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!file) return setError("Pick a PDF first.");
    const token = getToken();
    if (!token) return;

    setBusy(true);
    setStatus("Extracting text from your PDF…");
    try {
      const r = await ai.generate(token, file, {
        title: title.trim() || undefined,
        isPublic,
      });
      setStatus(`Gemini produced ${r.deck.cardCount} cards from ${r.meta.pageCount} pages. Opening deck…`);
      // brief pause to let the toast register
      setTimeout(() => router.push(`/app/decks/${r.deck.id}`), 400);
    } catch (e: any) {
      setError(e?.message || "Generation failed");
      setStatus(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack">
      <div className="card stack-sm">
        <div className="h2">🤖 Generate from PDF</div>
        <p className="muted" style={{ margin: 0 }}>
          Upload your lecture notes, exam prep PDF or textbook chapter. Gemini will scan it and extract a focused deck of flashcards — no manual typing.
        </p>
        <div className="muted" style={{ fontSize: 12 }}>
          Best results: text-based PDFs under ~30 pages. Scanned (image-only) PDFs won't work without OCR.
        </div>
      </div>

      <form className="stack" onSubmit={submit}>
        <button
          type="button"
          className="btn btn-block"
          style={{ padding: 24, fontSize: 16, borderStyle: "dashed", borderWidth: 2 }}
          onClick={() => fileRef.current?.click()}
        >
          {file ? `📎 ${file.name} (${(file.size / 1024).toFixed(0)} KB)` : "📎 Click to pick a PDF"}
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="application/pdf"
          onChange={onPick}
          style={{ display: "none" }}
        />

        <input className="input" placeholder="Deck title (auto-filled from filename)" value={title} onChange={(e) => setTitle(e.target.value)} />
        <label className="row" style={{ gap: 8 }}>
          <input type="checkbox" checked={isPublic} onChange={(e) => setIsPublic(e.target.checked)} />
          <span>Share the resulting deck publicly</span>
        </label>

        {error && <div style={{ color: "var(--danger)" }}>{error}</div>}
        {status && <div className="muted">{status}</div>}

        <button type="submit" className="btn btn-primary btn-block" disabled={busy || !file}>
          {busy ? "Generating…" : "Generate deck"}
        </button>
      </form>

      <div className="card muted" style={{ fontSize: 13 }}>
        <strong style={{ color: "var(--text)" }}>How it works</strong>
        <ol style={{ paddingLeft: 18, marginTop: 6 }}>
          <li>The PDF is parsed locally on the server with <code>pdf-parse</code>.</li>
          <li>Text is split into ~6k-char chunks so Gemini's response stays focused per section.</li>
          <li>Each chunk is sent to Gemini with a strict JSON schema (no free-form prose).</li>
          <li>Results are deduplicated by question text and saved as a new deck.</li>
        </ol>
      </div>
    </div>
  );
}
