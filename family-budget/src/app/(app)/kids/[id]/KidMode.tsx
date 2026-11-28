"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { ChevronLeft, Lock } from "lucide-react";
import { Sheet } from "@/components/Sheet";
import { kidDidChore, kidMoney } from "@/lib/actions";
import { moneySmart } from "@/lib/format";
import type { KidState } from "@/lib/kids";
import { GrownUps } from "../KidSettings";
import styles from "./kid.module.css";

const JARS = [
  { key: "spend", label: "Spend", color: "blue", emoji: "🛍️" },
  { key: "save", label: "Save", color: "green", emoji: "🐷" },
  { key: "give", label: "Give", color: "pink", emoji: "💝" },
] as const;

const MONEY = [
  { cents: 25, label: "25¢", kind: "coin" },
  { cents: 100, label: "$1", kind: "bill" },
  { cents: 500, label: "$5", kind: "bill" },
  { cents: 1000, label: "$10", kind: "bill" },
  { cents: 2000, label: "$20", kind: "bill" },
] as const;

const WHERE_FROM = [
  { emoji: "🎁", title: "A gift" },
  { emoji: "🦷", title: "Tooth fairy" },
  { emoji: "🪙", title: "I found it" },
  { emoji: "💪", title: "I earned it" },
];

/** Say it out loud — helps kids who are still learning to read. */
function say(text: string) {
  try {
    if (!("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 0.95;
    u.pitch = 1.1;
    window.speechSynthesis.speak(u);
  } catch {}
}
const spoken = (cents: number) => {
  const d = Math.floor(cents / 100), c = cents % 100;
  if (!d) return `${c} cents`;
  return `${d} ${d === 1 ? "dollar" : "dollars"}${c ? ` and ${c} cents` : ""}`;
};

export function KidMode({ kid }: { kid: KidState }) {
  const [flow, setFlow] = useState<null | "in" | "out">(null);
  const [grownUps, setGrownUps] = useState(false);
  const [celebrate, setCelebrate] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const goal = kid.goals[0];
  const maxJar = Math.max(kid.jars.spend, kid.jars.save, kid.jars.give, goal?.target_cents ?? 0, 500);

  function party(text: string) {
    setCelebrate(text);
    say(text);
    setTimeout(() => setCelebrate(null), 2200);
  }

  return (
    <div className={styles.screen} style={{ "--kid": `var(--${kid.color})` } as React.CSSProperties}>
      <header className={styles.top}>
        <Link href="/kids" className={styles.pill} aria-label="Back to Kids"><ChevronLeft size={20} /> Kids</Link>
        <HoldButton onHeld={() => setGrownUps(true)} />
      </header>

      <section className={styles.hello}>
        <div className={styles.avatar} aria-hidden>{kid.emoji}</div>
        <h1 className={styles.name}>Hi {kid.name}!</h1>
        <button className={styles.total} onClick={() => say(`You have ${spoken(kid.total)}`)} aria-label={`You have ${moneySmart(kid.total)}. Tap to hear it.`}>
          {moneySmart(kid.total)}
        </button>
        {kid.pending.length > 0 && <p className={styles.waiting}>⏳ {kid.pending.length} waiting for a grown-up</p>}
      </section>

      <section className={styles.jars} aria-label="My jars">
        {JARS.map((j) => {
          const v = kid.jars[j.key];
          return (
            <button key={j.key} className={styles.jarBtn} onClick={() => say(`${j.label} jar. ${spoken(v)}`)} aria-label={`${j.label} jar: ${moneySmart(v)}`}>
              <Jar fill={Math.max(0, v) / maxJar} color={j.color} />
              <span className={styles.jarEmoji} aria-hidden>{j.emoji}</span>
              <span className={styles.jarLabel}>{j.label}</span>
              <span className={styles.jarAmount}>{moneySmart(v)}</span>
            </button>
          );
        })}
      </section>

      {goal && (
        <section className={styles.card} aria-label="My goal">
          <div className={styles.goalRow}>
            <span className={styles.goalEmoji} aria-hidden>{goal.emoji}</span>
            <div style={{ flex: 1 }}>
              <div className={styles.cardTitle}>Saving for {goal.name}</div>
              <div className={styles.progress} role="progressbar" aria-valuemin={0} aria-valuemax={goal.target_cents} aria-valuenow={Math.min(kid.jars.save, goal.target_cents)}>
                <div style={{ width: `${Math.min(100, (kid.jars.save / goal.target_cents) * 100)}%` }} />
              </div>
              <div className={styles.goalText}>
                {kid.jars.save >= goal.target_cents ? "🎉 You did it! Ask a grown-up." : `${moneySmart(goal.target_cents - kid.jars.save)} more to go`}
              </div>
            </div>
          </div>
        </section>
      )}

      {kid.chores.length > 0 && (
        <section className={styles.card} aria-label="My chores">
          <div className={styles.cardTitle}>My Jobs</div>
          <div className={styles.chores}>
            {kid.chores.map((c) => {
              const done = kid.choresDoneToday.includes(c.id);
              return (
                <button key={c.id} className={styles.chore} disabled={done || pending} aria-pressed={done}
                  onClick={() => start(async () => { await kidDidChore(kid.id, c.id); party(`Great job! ${c.name}`); })}>
                  <span className={styles.choreEmoji} aria-hidden>{done ? "✅" : c.emoji}</span>
                  <span className={styles.choreName}>{c.name}</span>
                  <span className={styles.choreReward}>{done ? "Done today" : `+${moneySmart(c.reward_cents)}`}</span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      <div className={styles.actions}>
        <button className={styles.bigBtn} style={{ background: "var(--green)" }} onClick={() => { setFlow("in"); say("I got money!"); }}>
          <span aria-hidden>💰</span> I got money
        </button>
        <button className={styles.bigBtn} style={{ background: "var(--blue)" }} onClick={() => { setFlow("out"); say("I spent money"); }}>
          <span aria-hidden>🛍️</span> I spent money
        </button>
      </div>

      {kid.recent.length > 0 && (
        <section className={styles.card} aria-label="What happened">
          <div className={styles.cardTitle}>What Happened</div>
          <ul className={styles.history}>
            {kid.recent.slice(0, 8).map((e) => {
              const amt = e.spend_cents + e.save_cents + e.give_cents;
              return (
                <li key={e.id}>
                  <span aria-hidden>{e.emoji}</span>
                  <span style={{ flex: 1 }}>{e.title}</span>
                  <strong style={{ color: e.status === "declined" ? "var(--label-3)" : amt >= 0 ? "var(--green-text)" : "var(--label)", textDecoration: e.status === "declined" ? "line-through" : undefined }}>
                    {amt >= 0 ? "+" : "−"}{moneySmart(Math.abs(amt))}
                  </strong>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <Sheet open={flow !== null} onClose={() => setFlow(null)} label={flow === "in" ? "I got money" : "I spent money"}>
        {flow && <MoneyFlow kid={kid} direction={flow} onDone={(msg) => { setFlow(null); if (msg) party(msg); }} />}
      </Sheet>
      <Sheet open={grownUps} onClose={() => setGrownUps(false)} label="Grown-ups">
        <GrownUps kid={kid} onClose={() => setGrownUps(false)} />
      </Sheet>

      {celebrate && (
        <div className={styles.celebrate} role="status">
          <div className={styles.confetti} aria-hidden>{Array.from({ length: 24 }, (_, i) => <i key={i} style={{ "--i": i } as React.CSSProperties} />)}</div>
          <div className={styles.celebrateText}>⭐️ {celebrate}</div>
        </div>
      )}
    </div>
  );
}

function MoneyFlow({ kid, direction, onDone }: { kid: KidState; direction: "in" | "out"; onDone: (msg?: string) => void }) {
  const [picked, setPicked] = useState<number[]>([]);
  const [from, setFrom] = useState(WHERE_FROM[0]);
  const [jar, setJar] = useState<"spend" | "save" | "give">("spend");
  const [pending, start] = useTransition();
  const total = picked.reduce((a, b) => a + b, 0);
  const available = kid.jars[jar];

  function done() {
    start(async () => {
      await kidMoney(kid.id, direction === "in"
        ? { direction, cents: total, title: from.title, emoji: from.emoji }
        : { direction, cents: total, title: jar === "give" ? "I gave it away" : "I bought something", emoji: jar === "give" ? "💝" : "🛍️", jar });
      onDone(direction === "in" ? "Yay! A grown-up will check it." : "Got it! A grown-up will check it.");
    });
  }

  return (
    <div className="stack gap-24" style={{ paddingTop: 8 }}>
      <div className="center">
        <div className="t-headline c-2">{direction === "in" ? "How much did you get?" : "How much did you spend?"}</div>
        <div className={styles.flowTotal} aria-live="polite">{moneySmart(total)}</div>
        {direction === "out" && total > available && <div className="t-subhead c-red">That&rsquo;s more than your {jar} jar has.</div>}
      </div>

      <div className={styles.moneyPad} aria-label="Tap money to add it">
        {MONEY.map((m) => (
          <button key={m.cents} className={m.kind === "coin" ? styles.coin : styles.bill}
            onClick={() => { setPicked([...picked, m.cents]); say(spoken(total + m.cents)); }} aria-label={`Add ${m.label}`}>
            {m.label}
          </button>
        ))}
      </div>
      {picked.length > 0 && (
        <button className="btn plain" onClick={() => setPicked(picked.slice(0, -1))}>↩︎ Oops, undo</button>
      )}

      {direction === "in" ? (
        <div>
          <div className="t-headline c-2 center" style={{ marginBottom: 10 }}>Where did it come from?</div>
          <div className={styles.picker}>
            {WHERE_FROM.map((w) => (
              <button key={w.title} aria-pressed={w.title === from.title} onClick={() => { setFrom(w); say(w.title); }}>
                <span aria-hidden>{w.emoji}</span>{w.title}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div>
          <div className="t-headline c-2 center" style={{ marginBottom: 10 }}>Which jar?</div>
          <div className={styles.picker}>
            {JARS.map((j) => (
              <button key={j.key} aria-pressed={j.key === jar} onClick={() => { setJar(j.key); say(`${j.label} jar`); }}>
                <span aria-hidden>{j.emoji}</span>{j.label}
              </button>
            ))}
          </div>
        </div>
      )}

      <button className={styles.bigBtn} style={{ background: "var(--green)", width: "100%" }} disabled={!total || pending} onClick={done}>
        {pending ? "Saving…" : "All done!"}
      </button>
      <button className="btn plain" onClick={() => onDone()}>Never mind</button>
    </div>
  );
}

/** Press and hold for a second — easy for grown-ups, hard to hit by accident. */
function HoldButton({ onHeld }: { onHeld: () => void }) {
  const [progress, setProgress] = useState(0);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const stop = () => { if (timer.current) clearInterval(timer.current); timer.current = null; setProgress(0); };
  const begin = () => {
    stop();
    const t0 = Date.now();
    timer.current = setInterval(() => {
      const p = (Date.now() - t0) / 900;
      if (p >= 1) { stop(); navigator.vibrate?.(15); onHeld(); } else setProgress(p);
    }, 30);
  };
  useEffect(() => stop, []);
  return (
    <button className={styles.pill} onPointerDown={begin} onPointerUp={stop} onPointerLeave={stop} onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && onHeld()} aria-label="Grown-ups: press and hold"
      style={{ background: progress ? `linear-gradient(90deg, rgba(255,255,255,.55) ${progress * 100}%, rgba(255,255,255,.25) ${progress * 100}%)` : undefined }}>
      <Lock size={16} /> {progress ? "Hold…" : "Grown-ups"}
    </button>
  );
}

function Jar({ fill, color }: { fill: number; color: string }) {
  const h = 92 * Math.min(1, fill);
  const coins = Math.min(6, Math.ceil(fill * 6));
  return (
    <svg viewBox="0 0 100 130" className={styles.jar} aria-hidden>
      <defs>
        <clipPath id={`jar-${color}`}><path d="M22 30 Q14 34 14 46 V112 Q14 124 26 124 H74 Q86 124 86 112 V46 Q86 34 78 30 Z" /></clipPath>
      </defs>
      <rect x="26" y="12" width="48" height="16" rx="5" fill={`var(--${color})`} />
      <path d="M22 30 Q14 34 14 46 V112 Q14 124 26 124 H74 Q86 124 86 112 V46 Q86 34 78 30 Z" fill="rgba(255,255,255,.55)" stroke="rgba(0,0,0,.12)" strokeWidth="2" />
      <g clipPath={`url(#jar-${color})`}>
        <rect x="0" y={124 - h} width="100" height={h} fill={`var(--${color})`} style={{ transition: "y 1s, height 1s" }} />
        {Array.from({ length: coins }, (_, i) => (
          <ellipse key={i} cx={30 + ((i * 17) % 42)} cy={118 - i * 7} rx="9" ry="4" fill="#ffd60a" stroke="#c99700" strokeWidth="1.2" opacity={h > i * 7 ? 1 : 0} />
        ))}
      </g>
      <path d="M26 44 V100" stroke="rgba(255,255,255,.8)" strokeWidth="5" strokeLinecap="round" />
    </svg>
  );
}
