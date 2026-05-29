"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { motion, useMotionValue, useTransform, type PanInfo } from "framer-motion";
import AppShell from "@/components/AppShell";
import { study, type QueueItem } from "@/lib/api";
import { getToken } from "@/lib/session";
import { queueSwipe } from "@/lib/sync";
import { nextReview, DEFAULT_EF } from "@/lib/sm2";

const QUALITY_KNOW = 4;     // swipe right → "I knew it"
const QUALITY_DONT = 2;     // swipe left  → "didn't know"
const SWIPE_THRESHOLD = 110; // px drag distance to commit a decision

export default function StudyPage() {
  return (
    <AppShell title="Study">
      <Suspense fallback={<div style={{ display: "flex", justifyContent: "center", padding: 32 }}><span className="spinner" /></div>}>
        <StudyInner />
      </Suspense>
    </AppShell>
  );
}

function StudyInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const deckId = searchParams?.get("deckId") || undefined;

  const [queue, setQueue] = useState<QueueItem[] | null>(null);
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [stats, setStats] = useState({ knew: 0, didnt: 0 });

  // 1) Load the queue when the page mounts.
  useEffect(() => {
    const token = getToken();
    if (!token) return;
    (async () => {
      try {
        const { queue: q } = await study.queue(token, { deckId, limit: 30 });
        setQueue(q);
        setIndex(0);
      } catch (e: any) {
        setError(e?.message || "Could not load study queue");
      }
    })();
  }, [deckId]);

  const current = queue?.[index];
  const next1 = queue?.[index + 1];
  const next2 = queue?.[index + 2];

  // 2) Apply a swipe — update local UI immediately, queue the event to Dexie/sync.
  const commitSwipe = useCallback(
    (quality: number) => {
      if (!queue || !current) return;
      void queueSwipe(current.card.id, quality);
      // Locally compute next state — only used if the user navigates back to this card.
      try {
        nextReview({
          quality,
          repetitions: current.progress.repetitions,
          easinessFactor: current.progress.easinessFactor || DEFAULT_EF,
          interval: current.progress.interval,
        });
      } catch {}
      setStats((s) => quality >= 3 ? { ...s, knew: s.knew + 1 } : { ...s, didnt: s.didnt + 1 });
      setRevealed(false);
      setIndex((i) => i + 1);
    },
    [queue, current]
  );

  if (error) return <div className="card" style={{ color: "var(--danger)" }}>{error}</div>;
  if (!queue) return <div style={{ display: "flex", justifyContent: "center", padding: 32 }}><span className="spinner" /></div>;

  // 3) End-of-session screen.
  if (queue.length === 0) {
    return (
      <div className="card stack" style={{ textAlign: "center", padding: 28, marginTop: 16 }}>
        <div style={{ fontSize: 36 }}>🌳</div>
        <div className="h2">Nothing due right now</div>
        <div className="muted">
          You're all caught up. Take a break — the SM-2 schedule will surface cards when their forgetting curve dips again.
        </div>
        <Link href="/app" className="btn btn-primary btn-block">Back home</Link>
        <Link href="/app/import" className="btn btn-ghost btn-block">Or add a new deck from a PDF</Link>
      </div>
    );
  }
  if (index >= queue.length) {
    const total = stats.knew + stats.didnt;
    const pct = total > 0 ? Math.round((stats.knew / total) * 100) : 0;
    return (
      <div className="card stack" style={{ textAlign: "center", padding: 28, marginTop: 16 }}>
        <div style={{ fontSize: 36 }}>🎉</div>
        <div className="h2">Session complete</div>
        <div className="muted">
          Knew <strong style={{ color: "#22c55e" }}>{stats.knew}</strong> · Missed <strong style={{ color: "#ef4444" }}>{stats.didnt}</strong>
          <br />
          ({pct}% recall this round)
        </div>
        <div className="muted" style={{ fontSize: 13 }}>
          Cards you marked "didn't know" come back tomorrow. Hard ones get tighter intervals.
        </div>
        <button className="btn btn-primary btn-block" onClick={() => router.refresh()}>Study more</button>
        <Link href="/app" className="btn btn-ghost btn-block">Back home</Link>
      </div>
    );
  }

  const progressPct = Math.round((index / queue.length) * 100);

  return (
    <div className="stack">
      <div className="stack-sm">
        <div className="row-between">
          <div className="muted" style={{ fontSize: 13 }}>{index} / {queue.length} · {stats.knew + stats.didnt} swiped</div>
          {deckId && <Link href="/app" className="badge">Exit deck</Link>}
        </div>
        <div className="progress-bar"><div style={{ width: `${progressPct}%` }} /></div>
      </div>

      <div className="swipe-stage">
        {/* Render up to 3 cards stacked — the further back, the smaller / more
            translucent. Only the top one is interactive. */}
        {next2 && <BackgroundCard depth={2} item={next2} />}
        {next1 && <BackgroundCard depth={1} item={next1} />}
        <TopCard
          key={current!.card.id /* force a remount on advance for crisp animation */}
          item={current!}
          revealed={revealed}
          onReveal={() => setRevealed(true)}
          onSwipe={commitSwipe}
        />
      </div>

      <div className="swipe-actions">
        <button className="btn dontknow" onClick={() => commitSwipe(QUALITY_DONT)}>← Didn't know</button>
        <button className="btn know" onClick={() => commitSwipe(QUALITY_KNOW)}>Knew it →</button>
      </div>

      <p className="muted" style={{ fontSize: 12, textAlign: "center", marginTop: 4 }}>
        Tap the card to flip · drag to decide
      </p>
    </div>
  );
}

function BackgroundCard({ depth, item }: { depth: 1 | 2; item: QueueItem }) {
  const scale = depth === 1 ? 0.96 : 0.92;
  const y = depth === 1 ? 8 : 16;
  const opacity = depth === 1 ? 0.7 : 0.35;
  return (
    <div
      className="swipe-card"
      style={{
        transform: `translateY(${y}px) scale(${scale})`,
        opacity,
        zIndex: 3 - depth,
        pointerEvents: "none",
      }}
    >
      <div className="front" style={{ overflow: "hidden" }}>{item.card.front}</div>
    </div>
  );
}

function TopCard({
  item,
  revealed,
  onReveal,
  onSwipe,
}: {
  item: QueueItem;
  revealed: boolean;
  onReveal: () => void;
  onSwipe: (q: number) => void;
}) {
  const x = useMotionValue(0);
  const rotate = useTransform(x, [-300, 0, 300], [-12, 0, 12]);
  const knowOpacity = useTransform(x, [40, 160], [0, 1]);
  const dontKnowOpacity = useTransform(x, [-160, -40], [1, 0]);
  const cardOpacity = useTransform(x, [-300, -150, 0, 150, 300], [0, 1, 1, 1, 0]);

  const wasDragged = useRef(false);

  function onDragEnd(_: any, info: PanInfo) {
    const dx = info.offset.x + info.velocity.x * 0.08; // velocity-aware threshold
    if (dx > SWIPE_THRESHOLD) {
      onSwipe(QUALITY_KNOW);
    } else if (dx < -SWIPE_THRESHOLD) {
      onSwipe(QUALITY_DONT);
    } else {
      // Snap back
      x.set(0);
    }
  }

  return (
    <motion.div
      className="swipe-card"
      style={{ x, rotate, zIndex: 3, opacity: cardOpacity }}
      drag="x"
      dragConstraints={{ left: 0, right: 0 }}
      dragElastic={0.7}
      onDragStart={() => { wasDragged.current = true; }}
      onDragEnd={onDragEnd}
      onClick={() => {
        // A tiny drag fires both onDragEnd and onClick — gate the flip behind
        // a "drag delta < 8px" heuristic via the wasDragged flag we just reset.
        if (Math.abs(x.get()) < 8) onReveal();
        wasDragged.current = false;
      }}
    >
      {item.card.deckTitle && <span className="deck-tag">{item.card.deckTitle}</span>}
      <div>
        <div className="front">{item.card.front}</div>
        {revealed && <div className="back">{item.card.back}</div>}
      </div>
      {!revealed && <div className="hint-tap">Tap to reveal · drag to decide</div>}

      <motion.div className="swipe-overlay know" style={{ opacity: knowOpacity }}>Knew it</motion.div>
      <motion.div className="swipe-overlay dontknow" style={{ opacity: dontKnowOpacity }}>Forgot</motion.div>
    </motion.div>
  );
}
