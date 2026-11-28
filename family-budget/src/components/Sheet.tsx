"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

/**
 * Bottom sheet (iPhone) / centered modal (iPad, Mac). Drag the grabber or header down to dismiss.
 */
export function Sheet({
  open,
  onClose,
  title,
  leading,
  trailing,
  children,
  elevated,
  label,
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  leading?: React.ReactNode;
  trailing?: React.ReactNode;
  children: React.ReactNode;
  elevated?: boolean;
  label?: string;
}) {
  const [mounted, setMounted] = useState(open);
  const [closing, setClosing] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{ y: number; dy: number } | null>(null);

  useEffect(() => {
    if (open) {
      setMounted(true);
      setClosing(false);
    } else if (mounted) {
      setClosing(true);
      const t = setTimeout(() => setMounted(false), 280);
      return () => clearTimeout(t);
    }
  }, [open, mounted]);

  useEffect(() => {
    if (!mounted) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const focusable = ref.current?.querySelector<HTMLElement>("[autofocus], input, button");
    if (focusable && window.matchMedia("(hover: hover)").matches) focusable.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [mounted, onClose]);

  const onPointerDown = useCallback((e: React.PointerEvent) => {
    if (window.innerWidth >= 700) return;
    if ((e.target as HTMLElement).closest("button, a, input")) return;
    drag.current = { y: e.clientY, dy: 0 };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }, []);
  const onPointerMove = useCallback((e: React.PointerEvent) => {
    if (!drag.current || !ref.current) return;
    drag.current.dy = Math.max(0, e.clientY - drag.current.y);
    ref.current.style.transition = "none";
    ref.current.style.transform = `translateY(${drag.current.dy}px)`;
  }, []);
  const onPointerUp = useCallback(() => {
    if (!drag.current || !ref.current) return;
    const { dy } = drag.current;
    drag.current = null;
    ref.current.style.transition = "transform .3s cubic-bezier(0.32,0.72,0,1)";
    if (dy > 110) onClose();
    else ref.current.style.transform = "";
  }, [onClose]);

  if (!mounted || typeof document === "undefined") return null;
  return createPortal(
    <>
      <div className={`sheet-backdrop ${closing ? "closing" : ""}`} onClick={onClose} aria-hidden />
      <div ref={ref} className={`sheet ${elevated ? "elevated" : ""} ${closing ? "closing" : ""}`} role="dialog" aria-modal="true" aria-label={label ?? title}>
        <div onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp} style={{ touchAction: "none" }}>
          <div className="sheet-grabber" aria-hidden />
          {(title || leading || trailing) && (
            <div className="sheet-head">
              <div style={{ justifySelf: "start" }}>{leading}</div>
              <h2>{title}</h2>
              <div style={{ justifySelf: "end" }}>{trailing}</div>
            </div>
          )}
        </div>
        <div className="sheet-body">{children}</div>
      </div>
    </>,
    document.body,
  );
}
