"use client";

import { useEffect, useRef, useState } from "react";

/**
 * iOS-style navigation: a large title that scrolls away and hands off to a small
 * centered title in a translucent bar.
 */
export function Page({
  title,
  eyebrow,
  leading,
  trailing,
  titleAccessory,
  children,
}: {
  title: string;
  eyebrow?: string;
  leading?: React.ReactNode;
  trailing?: React.ReactNode;
  titleAccessory?: React.ReactNode;
  children: React.ReactNode;
}) {
  const sentinel = useRef<HTMLDivElement>(null);
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setScrolled(!e.isIntersecting), { rootMargin: "-44px 0px 0px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <>
      <header className={`navbar ${scrolled ? "scrolled" : ""}`}>
        <div className="navbar-row">
          <div className="navbar-leading">{leading}</div>
          <div className="navbar-inline-title" aria-hidden={!scrolled}>{title}</div>
          <div className="navbar-trailing">{trailing}</div>
        </div>
      </header>
      <div className="large-title">
        <h1 className="t-large" style={{ margin: 0 }}>
          {eyebrow && <span className="eyebrow">{eyebrow}</span>}
          {title}
        </h1>
        {titleAccessory}
      </div>
      <div ref={sentinel} aria-hidden style={{ height: 1 }} />
      <div className="content" style={{ paddingTop: 8 }}>{children}</div>
    </>
  );
}
