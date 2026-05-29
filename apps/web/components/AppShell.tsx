"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { getToken, clearToken } from "@/lib/session";
import { getPendingCount, installAutoFlush } from "@/lib/sync";

/**
 * Layout wrapper for the authenticated /app/* routes. Provides:
 *  - top header with brand + sync indicator + sign-out
 *  - bottom navigation (Home / Study / Create / Discover)
 *  - automatic redirect to /login if no token
 *  - online/offline detection + a pending-sync count
 */
export default function AppShell({ children, title }: { children: React.ReactNode; title?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [online, setOnline] = useState(true);
  const [pending, setPending] = useState(0);

  useEffect(() => {
    if (!getToken()) {
      router.replace("/login");
      return;
    }
    setAuthed(true);
    installAutoFlush();
  }, [router]);

  useEffect(() => {
    if (typeof navigator !== "undefined") setOnline(navigator.onLine);
    const goOnline = () => setOnline(true);
    const goOffline = () => setOnline(false);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
    };
  }, []);

  useEffect(() => {
    let cancel = false;
    async function poll() {
      const n = await getPendingCount();
      if (!cancel) setPending(n);
    }
    poll();
    const t = setInterval(poll, 4000);
    return () => { cancel = true; clearInterval(t); };
  }, []);

  if (!authed) {
    return (
      <main className="shell">
        <div className="shell-body" style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "60vh" }}>
          <span className="spinner" />
        </div>
      </main>
    );
  }

  return (
    <main className="shell">
      <header className="shell-header">
        <div className="row-between">
          <div>
            <div className="label">FlashSwipe</div>
            <div className="h2">{title || "Home"}</div>
          </div>
          <div className="row" style={{ gap: 8 }}>
            <span className="badge" title={online ? "Connected" : "Offline — your swipes will sync when you're back online"}>
              <span className={`dot ${online ? "online" : "offline"}`} />
              {online ? "Online" : "Offline"}
              {pending > 0 ? ` · ${pending} pending` : ""}
            </span>
            <button
              className="btn btn-ghost"
              style={{ padding: "6px 10px", fontSize: 12 }}
              onClick={() => { clearToken(); router.replace("/login"); }}
            >
              Sign out
            </button>
          </div>
        </div>
      </header>
      <div className="shell-body">{children}</div>
      <nav className="bottom-nav">
        <NavItem href="/app" pathname={pathname} icon="🏠" label="Home" />
        <NavItem href="/app/study" pathname={pathname} icon="🃏" label="Study" />
        <NavItem href="/app/create" pathname={pathname} icon="✏️" label="Create" />
        <NavItem href="/app/import" pathname={pathname} icon="🤖" label="AI" />
        <NavItem href="/app/discover" pathname={pathname} icon="🌍" label="Browse" />
      </nav>
    </main>
  );
}

function NavItem({ href, icon, label, pathname }: { href: string; icon: string; label: string; pathname: string | null }) {
  const active = pathname === href || (href !== "/app" && pathname?.startsWith(href));
  return (
    <Link href={href} className={active ? "active" : ""}>
      <span className="icon">{icon}</span>
      <span>{label}</span>
    </Link>
  );
}
