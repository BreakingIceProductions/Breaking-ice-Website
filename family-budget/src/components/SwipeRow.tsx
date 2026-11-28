"use client";

import { useRef, useState } from "react";

/**
 * iOS-style swipe actions: drag a row left to reveal Delete, or swipe all the way to delete.
 */
export function SwipeRow({ children, onDelete, label = "Delete" }: { children: React.ReactNode; onDelete: () => void; label?: string }) {
  const [x, setX] = useState(0);
  const [anim, setAnim] = useState(false);
  const start = useRef<{ x: number; y: number; base: number; locked: null | "h" | "v" } | null>(null);
  const moved = useRef(false);
  const REVEAL = 88;

  const settle = (to: number) => { setAnim(true); setX(to); };

  return (
    <div style={{ position: "relative", overflow: "hidden" }}>
      <button aria-hidden={x === 0} tabIndex={x === 0 ? -1 : 0} onClick={() => { settle(0); onDelete(); }}
        style={{ position: "absolute", inset: "0 0 0 auto", width: Math.max(REVEAL, -x), background: "var(--red)", color: "#fff", fontWeight: 600, fontSize: 15, display: "grid", placeItems: "center" }}>
        {label}
      </button>
      <div
        style={{ transform: `translateX(${x}px)`, transition: anim ? "transform .3s cubic-bezier(.32,.72,0,1)" : "none", touchAction: "pan-y", position: "relative" }}
        onTransitionEnd={() => setAnim(false)}
        onPointerDown={(e) => { if (e.pointerType === "mouse") return; start.current = { x: e.clientX, y: e.clientY, base: x, locked: null }; moved.current = false; }}
        onPointerMove={(e) => {
          const s = start.current;
          if (!s) return;
          const dx = e.clientX - s.x, dy = e.clientY - s.y;
          if (!s.locked) { if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return; s.locked = Math.abs(dx) > Math.abs(dy) ? "h" : "v"; }
          if (s.locked === "v") return;
          moved.current = true;
          setAnim(false);
          setX(Math.min(0, s.base + dx));
        }}
        onPointerUp={() => {
          const s = start.current; start.current = null;
          if (!s || s.locked !== "h") return;
          const w = (typeof window !== "undefined" ? window.innerWidth : 400);
          if (x < -w * 0.55) { settle(-w); setTimeout(onDelete, 200); }
          else settle(x < -REVEAL / 2 ? -REVEAL : 0);
        }}
        onPointerCancel={() => { start.current = null; settle(0); }}
        onClickCapture={(e) => { if (moved.current || x !== 0) { e.preventDefault(); e.stopPropagation(); moved.current = false; settle(0); } }}
      >
        {children}
      </div>
    </div>
  );
}
