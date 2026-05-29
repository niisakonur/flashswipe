import Link from "next/link";

export default function Landing() {
  return (
    <main className="shell">
      <div className="shell-body" style={{ paddingBottom: 16 }}>
        <div className="stack" style={{ marginTop: 32 }}>
          <span className="badge cyan">Spaced repetition · Offline-first · AI-generated decks</span>
          <h1 className="h1 gradient-text" style={{ fontSize: 38 }}>FlashSwipe</h1>
          <p className="muted" style={{ fontSize: 16 }}>
            Hap bilgi, swipe ile çalış. Bildiğin kartları sağa, bilmediğini sola at —
            <strong style={{ color: "var(--text)" }}> Ebbinghaus unutma eğrisine göre </strong>
            sana tam zamanında geri gelir.
          </p>
        </div>

        <div className="stack" style={{ marginTop: 28 }}>
          <Link href="/register" className="btn btn-primary btn-block">Create account</Link>
          <Link href="/login" className="btn btn-ghost btn-block">I already have one</Link>
        </div>

        <div className="card" style={{ marginTop: 32 }}>
          <div className="label">Under the hood</div>
          <ul style={{ margin: "8px 0 0", paddingLeft: 20, color: "var(--text-dim)" }}>
            <li>SuperMemo SM-2 scheduling (mirrored client + server)</li>
            <li>IndexedDB via Dexie — works on the metro</li>
            <li>Gemini API → upload a PDF → automatic deck</li>
            <li>framer-motion Tinder-style swipe at 60fps</li>
            <li>PostgreSQL + Prisma · Node + Express · Next.js 14 PWA</li>
          </ul>
        </div>
      </div>
    </main>
  );
}
