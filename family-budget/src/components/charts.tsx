"use client";

import { useId, useMemo, useRef, useState } from "react";
import { moneyCompact, moneyWhole } from "@/lib/format";

/* ============================== Activity ring ============================== */

/** Fitness-style ring. Past 100% it keeps going, with a darker second lap. */
export function Ring({ value, max, color, size = 120, stroke = 16, track = true, children, label }: {
  value: number;
  max: number;
  color: string;
  size?: number;
  stroke?: number;
  track?: boolean;
  children?: React.ReactNode;
  label?: string;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = max > 0 ? value / max : 0;
  const lap1 = Math.min(pct, 1);
  const lap2 = Math.max(0, Math.min(pct - 1, 1));
  return (
    <div style={{ position: "relative", width: size, height: size, flex: "none" }} role="img" aria-label={label ?? `${Math.round(pct * 100)}%`}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ transform: "rotate(-90deg)" }} aria-hidden>
        {track && <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={`color-mix(in srgb, var(--${color}) 22%, transparent)`} strokeWidth={stroke} />}
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={`var(--${color})`} strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={`${lap1 * c} ${c}`} style={{ transition: "stroke-dasharray 1s cubic-bezier(.32,.72,0,1)" }} />
        {lap2 > 0 && (
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={`color-mix(in srgb, var(--${color}) 70%, #000)`} strokeWidth={stroke} strokeLinecap="round"
            strokeDasharray={`${Math.max(lap2 * c, 0.01)} ${c}`} />
        )}
      </svg>
      {children && <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", textAlign: "center" }}>{children}</div>}
    </div>
  );
}

/** Three concentric rings, like Activity. */
export function RingStack({ rings, size = 150 }: { rings: { value: number; max: number; color: string; label: string }[]; size?: number }) {
  const stroke = size / 9.5;
  return (
    <div style={{ position: "relative", width: size, height: size }} role="img"
      aria-label={rings.map((r) => `${r.label} ${r.max ? Math.round((r.value / r.max) * 100) : 0}%`).join(", ")}>
      {rings.map((r, i) => {
        const s = size - i * (stroke * 2 + 4);
        return (
          <div key={i} style={{ position: "absolute", top: (size - s) / 2, left: (size - s) / 2 }}>
            <Ring value={r.value} max={r.max} color={r.color} size={s} stroke={stroke} label={r.label} />
          </div>
        );
      })}
    </div>
  );
}

/* ================================= Tooltip ================================ */

function Tip({ x, y, title, value }: { x: number; y: number; title: string; value: string }) {
  return (
    <div className="chart-tip" style={{ left: x, top: y }}>
      <span className="c-2">{title}</span>
      <strong>{value}</strong>
    </div>
  );
}

/* ================================== Donut ================================= */

export function Donut({ segments, size = 180, thickness = 26, center }: {
  segments: { label: string; value: number; color: string }[];
  size?: number;
  thickness?: number;
  center?: React.ReactNode;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const total = segments.reduce((a, s) => a + s.value, 0);
  const r = (size - thickness) / 2;
  const c = 2 * Math.PI * r;
  const gap = segments.length > 1 ? 2.5 : 0; // surface gap between slices
  let acc = 0;
  return (
    <div style={{ position: "relative", width: size, height: size, flex: "none" }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ transform: "rotate(-90deg)" }} role="img"
        aria-label={segments.map((s) => `${s.label} ${moneyWhole(s.value)}`).join(", ")}>
        {total === 0 && <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--fill-3)" strokeWidth={thickness} />}
        {segments.map((s, i) => {
          const len = (s.value / total) * c;
          const dash = Math.max(0, len - gap);
          const el = (
            <circle key={s.label} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={`var(--${s.color})`}
              strokeWidth={hover === i ? thickness + 6 : thickness} strokeDasharray={`${dash} ${c - dash}`} strokeDashoffset={-acc}
              opacity={hover === null || hover === i ? 1 : 0.35}
              style={{ transition: "opacity .2s, stroke-width .2s", cursor: "pointer" }}
              onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)} onClick={() => setHover(hover === i ? null : i)} />
          );
          acc += len;
          return el;
        })}
      </svg>
      <div style={{ position: "absolute", inset: thickness + 4, display: "grid", placeItems: "center", textAlign: "center", pointerEvents: "none" }}>
        {hover !== null ? (
          <div>
            <div className="t-caption c-2" style={{ maxWidth: size - thickness * 2 - 16, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{segments[hover].label}</div>
            <div className="t-title3 tabular">{moneyWhole(segments[hover].value)}</div>
            <div className="t-caption c-2">{Math.round((segments[hover].value / total) * 100)}%</div>
          </div>
        ) : center}
      </div>
    </div>
  );
}

/* ================================ Bar chart ================================ */

/** Screen Time–style vertical bars with a dashed average line. */
export function Bars({ data, height = 150, color = "blue", average, highlightLast = true, format = moneyWhole, ariaLabel }: {
  data: { label: string; value: number; title?: string; muted?: boolean }[];
  height?: number;
  color?: string;
  average?: number;
  highlightLast?: boolean;
  format?: (n: number) => string;
  ariaLabel: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const W = 320;
  const H = height;
  const top = 8;
  const bottom = 20;
  const right = 36;
  const max = niceMax(Math.max(...data.map((d) => d.value), average ?? 0, 1));
  const plotW = W - right;
  const step = plotW / data.length;
  const bw = Math.min(step * 0.62, 26);
  const y = (v: number) => top + (H - top - bottom) * (1 - v / max);
  return (
    <div ref={wrap} style={{ position: "relative" }}>
      <svg className="chart-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={ariaLabel}
        onPointerLeave={() => setHover(null)}>
        {[0, 0.5, 1].map((f) => (
          <g key={f}>
            <line x1={0} x2={plotW} y1={y(max * f)} y2={y(max * f)} stroke="var(--separator)" strokeWidth={0.5} strokeDasharray={f === 0 ? undefined : "2 3"} />
            <text x={W} y={y(max * f) + 4} textAnchor="end">{moneyCompact(max * f)}</text>
          </g>
        ))}
        {data.map((d, i) => {
          const x = i * step + (step - bw) / 2;
          const h = Math.max(d.value > 0 ? 3 : 0, H - bottom - y(d.value));
          const isLast = i === data.length - 1;
          const fill = d.muted ? "var(--fill)" : hover === i || (highlightLast && isLast && hover === null) ? `var(--${color})` : `color-mix(in srgb, var(--${color}) 55%, var(--bg-secondary))`;
          return (
            <g key={i} onPointerEnter={() => setHover(i)} onClick={() => setHover(i)} style={{ cursor: "pointer" }}>
              <rect x={i * step} y={top} width={step} height={H - top} fill="transparent" />
              <path d={roundedTopBar(x, H - bottom - h, bw, h, Math.min(4, bw / 2))} fill={fill} style={{ transition: "fill .15s" }} />
              {(data.length <= 12 || i % 2 === 0) && <text x={x + bw / 2} y={H - 5} textAnchor="middle" style={{ fontWeight: isLast ? 600 : 400 }}>{d.label}</text>}
            </g>
          );
        })}
        {average !== undefined && average > 0 && (
          <g pointerEvents="none">
            <line x1={0} x2={plotW} y1={y(average)} y2={y(average)} stroke="var(--green)" strokeWidth={1.5} strokeDasharray="4 3" />
            <text x={2} y={y(average) - 4} style={{ fill: "var(--green-text)", fontWeight: 600 }}>avg</text>
          </g>
        )}
      </svg>
      {hover !== null && wrap.current && (
        <Tip x={((hover * step + step / 2) / W) * wrap.current.clientWidth} y={(y(data[hover].value) / H) * wrap.current.clientHeight}
          title={data[hover].title ?? data[hover].label} value={format(data[hover].value)} />
      )}
    </div>
  );
}

/* ============================ Net (diverging) bars ========================= */

export function NetBars({ data, height = 150, ariaLabel }: { data: { label: string; value: number; title: string }[]; height?: number; ariaLabel: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const W = 320, H = height, top = 8, bottom = 20, right = 40;
  const ext = niceMax(Math.max(...data.map((d) => Math.abs(d.value)), 1));
  const plotW = W - right;
  const step = plotW / data.length;
  const bw = Math.min(step * 0.62, 26);
  const mid = top + (H - top - bottom) / 2;
  const scale = (H - top - bottom) / 2 / ext;
  return (
    <div ref={wrap} style={{ position: "relative" }}>
      <svg className="chart-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={ariaLabel} onPointerLeave={() => setHover(null)}>
        <line x1={0} x2={plotW} y1={mid} y2={mid} stroke="var(--label-3)" strokeWidth={1} />
        <text x={W} y={top + 8} textAnchor="end">+{moneyCompact(ext)}</text>
        <text x={W} y={mid + 4} textAnchor="end">$0</text>
        <text x={W} y={H - bottom} textAnchor="end">−{moneyCompact(ext)}</text>
        {data.map((d, i) => {
          const x = i * step + (step - bw) / 2;
          const h = Math.max(d.value !== 0 ? 2 : 0, Math.abs(d.value) * scale);
          const pos = d.value >= 0;
          const col = pos ? "var(--green)" : "var(--red)";
          return (
            <g key={i} onPointerEnter={() => setHover(i)} onClick={() => setHover(i)} style={{ cursor: "pointer" }}>
              <rect x={i * step} y={top} width={step} height={H - top} fill="transparent" />
              <path d={pos ? roundedTopBar(x, mid - h, bw, h, Math.min(4, bw / 2)) : roundedBottomBar(x, mid, bw, h, Math.min(4, bw / 2))} fill={col} opacity={hover === null || hover === i ? 1 : 0.45} />
              {(data.length <= 12 || i % 2 === 0) && <text x={x + bw / 2} y={H - 5} textAnchor="middle">{d.label}</text>}
            </g>
          );
        })}
      </svg>
      {hover !== null && wrap.current && (
        <Tip x={((hover * step + step / 2) / W) * wrap.current.clientWidth}
          y={((data[hover].value >= 0 ? mid - Math.abs(data[hover].value) * scale : mid) / H) * wrap.current.clientHeight}
          title={data[hover].title} value={`${data[hover].value >= 0 ? "Saved " : "Over by "}${moneyWhole(Math.abs(data[hover].value))}`} />
      )}
    </div>
  );
}

/* ======================= Cumulative spending (this vs last) ================ */

export function PaceLine({ current, previous, dayOfMonth, budget, height = 170, ariaLabel }: {
  current: number[];
  previous: number[];
  dayOfMonth: number;
  budget?: number;
  height?: number;
  ariaLabel: string;
}) {
  const gid = useId().replace(/:/g, "");
  const wrap = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const W = 320, H = height, top = 10, bottom = 20, right = 40;
  const cum = (a: number[]) => a.reduce<number[]>((o, v) => (o.push((o.at(-1) ?? 0) + v), o), []);
  const cur = cum(current).slice(0, Math.max(dayOfMonth, 0));
  const prev = cum(previous);
  const days = current.length;
  const max = niceMax(Math.max(cur.at(-1) ?? 0, prev.at(-1) ?? 0, budget ?? 0, 1));
  const plotW = W - right;
  const x = (d: number) => (d / Math.max(days - 1, 1)) * plotW;
  const y = (v: number) => top + (H - top - bottom) * (1 - v / max);
  const line = (arr: number[]) => arr.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("");
  const area = cur.length ? `${line(cur)}L${x(cur.length - 1)},${y(0)}L0,${y(0)}Z` : "";

  function onMove(e: React.PointerEvent<SVGSVGElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * W;
    setHover(Math.max(0, Math.min(days - 1, Math.round((px / plotW) * (days - 1)))));
  }
  const ticks = [0, Math.floor(days / 2) - 1, days - 1];
  return (
    <div ref={wrap} style={{ position: "relative" }}>
      <svg className="chart-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={ariaLabel}
        onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={() => setHover(null)} style={{ touchAction: "pan-y" }}>
        <defs>
          <linearGradient id={`g${gid}`} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="var(--blue)" stopOpacity="0.28" />
            <stop offset="1" stopColor="var(--blue)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0, 0.5, 1].map((f) => (
          <g key={f}>
            <line x1={0} x2={plotW} y1={y(max * f)} y2={y(max * f)} stroke="var(--separator)" strokeWidth={0.5} strokeDasharray={f === 0 ? undefined : "2 3"} />
            <text x={W} y={y(max * f) + 4} textAnchor="end">{moneyCompact(max * f)}</text>
          </g>
        ))}
        {ticks.map((t) => <text key={t} x={x(t)} y={H - 5} textAnchor={t === 0 ? "start" : t === days - 1 ? "end" : "middle"}>{t + 1}</text>)}
        {budget ? (
          <g>
            <line x1={0} x2={plotW} y1={y(budget)} y2={y(budget)} stroke="var(--orange)" strokeWidth={1.5} strokeDasharray="4 3" />
            <text x={2} y={y(budget) - 4} style={{ fill: "var(--orange-text)", fontWeight: 600 }}>Budget</text>
          </g>
        ) : null}
        <path d={line(prev)} fill="none" stroke="var(--gray)" strokeWidth={2} strokeLinejoin="round" opacity={0.6} />
        {area && <path d={area} fill={`url(#g${gid})`} />}
        {cur.length > 0 && <path d={line(cur)} fill="none" stroke="var(--blue)" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />}
        {cur.length > 0 && <circle cx={x(cur.length - 1)} cy={y(cur.at(-1)!)} r={4.5} fill="var(--blue)" stroke="var(--bg-secondary)" strokeWidth={2} />}
        {hover !== null && (
          <g pointerEvents="none">
            <line x1={x(hover)} x2={x(hover)} y1={top} y2={H - bottom} stroke="var(--label-3)" strokeWidth={1} />
            {hover < cur.length && <circle cx={x(hover)} cy={y(cur[hover])} r={4} fill="var(--blue)" stroke="var(--bg-secondary)" strokeWidth={2} />}
            {hover < prev.length && <circle cx={x(hover)} cy={y(prev[hover])} r={3.5} fill="var(--gray)" stroke="var(--bg-secondary)" strokeWidth={2} />}
          </g>
        )}
      </svg>
      {hover !== null && wrap.current && (
        <div className="chart-tip" style={{ left: Math.min(Math.max((x(hover) / W) * wrap.current.clientWidth, 70), wrap.current.clientWidth - 70), top: 0, transform: "translate(-50%, -100%)" }}>
          <span className="c-2">Day {hover + 1}</span>
          {hover < cur.length && <strong style={{ color: "var(--blue-text)" }}>{moneyWhole(cur[hover])} this month</strong>}
          {hover < prev.length && <span className="c-2 tabular" style={{ display: "block" }}>{moneyWhole(prev[hover])} last month</span>}
        </div>
      )}
      <div className="legend" aria-hidden>
        <span><i style={{ background: "var(--blue)" }} />This month</span>
        <span><i style={{ background: "var(--gray)", opacity: 0.6 }} />Last month</span>
        {budget ? <span><i style={{ background: "var(--orange)" }} />Budget</span> : null}
      </div>
    </div>
  );
}

/* ============================ Calendar heat map ============================ */

export function CalendarHeat({ month, daily, onPick }: { month: string; daily: number[]; onPick?: (day: number) => void }) {
  const [sel, setSel] = useState<number | null>(null);
  const [y, m] = month.split("-").map(Number);
  const firstDow = new Date(y, m - 1, 1).getDay();
  const max = Math.max(...daily, 1);
  const cells: (number | null)[] = [...Array(firstDow).fill(null), ...daily.map((_, i) => i)];
  const levels = [0, 0.18, 0.36, 0.58, 0.82];
  const level = (v: number) => (v <= 0 ? 0 : v < max * 0.15 ? 1 : v < max * 0.35 ? 2 : v < max * 0.65 ? 3 : 4);
  return (
    <div>
      <div role="grid" aria-label="Spending by day" style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 4 }}>
        {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => <div key={i} className="t-caption2 c-2 center" aria-hidden>{d}</div>)}
        {cells.map((d, i) =>
          d === null ? <div key={i} /> : (
            <button key={i} role="gridcell" aria-label={`${month}-${String(d + 1).padStart(2, "0")}: ${moneyWhole(daily[d])}`}
              onClick={() => { setSel(d); onPick?.(d + 1); }}
              style={{
                aspectRatio: "1", borderRadius: 6, fontSize: 11, fontVariantNumeric: "tabular-nums",
                background: daily[d] > 0 ? `color-mix(in srgb, var(--blue) ${levels[level(daily[d])] * 100}%, var(--fill-4))` : "var(--fill-4)",
                color: level(daily[d]) >= 3 ? "#fff" : "var(--label-2)",
                outline: sel === d ? "2px solid var(--label)" : "none", outlineOffset: 1,
              }}>
              {d + 1}
            </button>
          ),
        )}
      </div>
      <div className="hstack between mt-8 t-caption c-2">
        <span>{sel !== null ? `${new Date(y, m - 1, sel + 1).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}: ${moneyWhole(daily[sel])}` : "Tap a day"}</span>
        <span className="hstack gap-4" aria-hidden>Less {levels.map((l, i) => <i key={i} style={{ width: 10, height: 10, borderRadius: 3, background: i ? `color-mix(in srgb, var(--blue) ${l * 100}%, var(--fill-4))` : "var(--fill-4)" }} />)} More</span>
      </div>
    </div>
  );
}

/* ====================== Storage-style proportion bar ====================== */

export function ProportionBar({ segments, height = 22 }: { segments: { label: string; value: number; color: string }[]; height?: number }) {
  const total = segments.reduce((a, s) => a + s.value, 0) || 1;
  const [hover, setHover] = useState<number | null>(null);
  return (
    <div>
      <div role="img" aria-label={segments.map((s) => `${s.label} ${Math.round((s.value / total) * 100)}%`).join(", ")}
        style={{ display: "flex", gap: 2, height, borderRadius: 6, overflow: "hidden", background: "var(--fill-4)" }}>
        {segments.map((s, i) => (
          <div key={s.label} title={`${s.label}: ${moneyWhole(s.value)}`} onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)}
            style={{ flex: `${s.value} 0 0`, minWidth: 3, background: `var(--${s.color})`, opacity: hover === null || hover === i ? 1 : 0.4, transition: "opacity .15s" }} />
        ))}
      </div>
      <div className="legend">
        {segments.map((s, i) => (
          <span key={s.label} style={{ fontWeight: hover === i ? 600 : 400, color: hover === i ? "var(--label)" : undefined }}>
            <i style={{ background: `var(--${s.color})` }} />{s.label} <span className="tabular">{Math.round((s.value / total) * 100)}%</span>
          </span>
        ))}
      </div>
    </div>
  );
}

/* ================================ Sparkline =============================== */

export function Spark({ values, color = "blue", width = 64, height = 24 }: { values: number[]; color?: string; width?: number; height?: number }) {
  const path = useMemo(() => {
    const max = Math.max(...values, 1);
    return values.map((v, i) => `${i ? "L" : "M"}${((i / Math.max(values.length - 1, 1)) * width).toFixed(1)},${(height - 2 - (v / max) * (height - 4)).toFixed(1)}`).join("");
  }, [values, width, height]);
  return (
    <svg width={width} height={height} aria-hidden>
      <path d={path} fill="none" stroke={`var(--${color})`} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/* ================================= helpers ================================ */

function niceMax(v: number) {
  const pow = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / pow;
  const nice = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10;
  return nice * pow;
}

function roundedTopBar(x: number, y: number, w: number, h: number, r: number) {
  if (h <= 0) return "";
  const rr = Math.min(r, h);
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`;
}
function roundedBottomBar(x: number, y: number, w: number, h: number, r: number) {
  if (h <= 0) return "";
  const rr = Math.min(r, h);
  return `M${x},${y}V${y + h - rr}Q${x},${y + h} ${x + rr},${y + h}H${x + w - rr}Q${x + w},${y + h} ${x + w},${y + h - rr}V${y}Z`;
}
