"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { auth } from "@/lib/api";
import { setToken, setUser } from "@/lib/session";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const { token, user } = await auth.login({ email, password });
      setToken(token);
      setUser(user);
      router.push("/app");
    } catch (e: any) {
      setError(e?.message || "Could not sign in");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="shell">
      <div className="shell-body">
        <Link href="/" className="muted">&larr; Back</Link>
        <h1 className="h1" style={{ marginTop: 16 }}>Sign in</h1>

        <form className="stack" style={{ marginTop: 24 }} onSubmit={onSubmit}>
          <input className="input" type="email" placeholder="Email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          <input className="input" type="password" placeholder="Password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          {error && <div style={{ color: "var(--danger)" }}>{error}</div>}
          <button className="btn btn-primary btn-block" type="submit" disabled={submitting}>
            {submitting ? "Signing in…" : "Sign in"}
          </button>
          <Link href="/register" className="btn btn-ghost btn-block">Create an account</Link>
        </form>
      </div>
    </main>
  );
}
