"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { auth } from "@/lib/api";
import { setToken, setUser } from "@/lib/session";

export default function RegisterPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const { token, user } = await auth.register({ email, password, displayName: displayName || undefined });
      setToken(token);
      setUser(user);
      router.push("/app");
    } catch (e: any) {
      setError(e?.message || "Could not register");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="shell">
      <div className="shell-body">
        <Link href="/" className="muted">&larr; Back</Link>
        <h1 className="h1" style={{ marginTop: 16 }}>Create your account</h1>
        <p className="muted">Sync your decks across devices and unlock AI-generated cards from PDFs.</p>

        <form className="stack" style={{ marginTop: 24 }} onSubmit={onSubmit}>
          <input className="input" type="text" placeholder="Display name (optional)" value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
          <input className="input" type="email" placeholder="Email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          <input className="input" type="password" placeholder="Password (min 8 chars)" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} />
          {error && <div style={{ color: "var(--danger)" }}>{error}</div>}
          <button className="btn btn-primary btn-block" type="submit" disabled={submitting}>
            {submitting ? "Creating…" : "Create account"}
          </button>
          <Link href="/login" className="btn btn-ghost btn-block">I already have an account</Link>
        </form>
      </div>
    </main>
  );
}
