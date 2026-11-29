"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Trash, X } from "lucide-react";
import { Segmented } from "@/components/Segmented";
import { useToast } from "@/components/Toast";
import { completeGoal, decideKidEntry, deleteChore, deleteGoal, deleteKid, kidMoney, saveChore, saveGoal, saveKid, setKidJars } from "@/lib/actions";
import { moneySmart } from "@/lib/format";
import type { KidState, KidEntry } from "@/lib/kids";

export const KID_EMOJI = ["🦄", "🦖", "🐻", "🐼", "🦊", "🐸", "🐯", "🐰", "🐶", "🐱", "🦁", "🐧", "🐙", "🦋", "🐝", "🐢", "🚀", "⚽️", "🌈", "⭐️"];
export const KID_COLORS = ["purple", "green", "blue", "orange", "pink", "teal", "red", "indigo"];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const SPLITS = [
  { label: "Half & half", v: [50, 40, 10] },
  { label: "Big saver", v: [30, 60, 10] },
  { label: "Even", v: [34, 33, 33] },
  { label: "All spend", v: [100, 0, 0] },
];
const GOAL_EMOJI = ["🎨", "🧸", "🚲", "🎮", "📚", "🦕", "⚽️", "🎧", "🛴", "🎁"];
const CHORE_EMOJI = ["🛏️", "🧸", "🐶", "🍽️", "🪥", "🧺", "🌱", "🗑️", "📖", "🧹"];

/** Create or edit a child: look, allowance and how money splits between jars. */
export function KidForm({ kid, onDone }: { kid?: KidState; onDone: (id?: string) => void }) {
  const toast = useToast();
  const [name, setName] = useState(kid?.name ?? "");
  const [emoji, setEmoji] = useState(kid?.emoji ?? KID_EMOJI[0]);
  const [color, setColor] = useState(kid?.color ?? KID_COLORS[0]);
  const [allowance, setAllowance] = useState(kid ? kid.allowance_cents / 100 : 5);
  const [day, setDay] = useState(kid?.allowance_day ?? 6);
  const [split, setSplit] = useState<number[]>(kid ? [kid.split_spend, kid.split_save, kid.split_give] : [50, 40, 10]);
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();

  const save = () =>
    start(async () => {
      try {
        const id = await saveKid({
          id: kid?.id, name, emoji, color, allowance_cents: Math.round(allowance * 100), allowance_day: day,
          split_spend: split[0], split_save: split[1], split_give: split[2],
        });
        toast(kid ? "Saved" : `Added ${name}`);
        onDone(id);
      } catch (e) {
        setErr(e instanceof Error ? e.message : "Couldn't save.");
      }
    });

  return (
    <div className="stack gap-24">
      <div className="sheet-head" style={{ margin: "-4px calc(-1 * var(--gutter)) 0" }}>
        <button className="nav-btn" onClick={() => onDone()}>Cancel</button>
        <h2>{kid ? "Edit" : "Add Child"}</h2>
        <button className="nav-btn strong" onClick={save} disabled={pending || !name.trim()}>{kid ? "Done" : "Add"}</button>
      </div>
      <div className="center">
        <div style={{ width: 96, height: 96, borderRadius: "50%", background: `var(--${color})`, display: "grid", placeItems: "center", fontSize: 54, margin: "0 auto" }} aria-hidden>{emoji}</div>
      </div>
      <div className="list">
        <div className="field"><label htmlFor="k-name">Name</label><input id="k-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="First name" autoFocus={!kid} /></div>
      </div>
      <section>
        <div className="section-header"><span className="caps">Picture</span></div>
        <div className="card card-pad" role="radiogroup" aria-label="Picture" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(44px, 1fr))", gap: 6 }}>
          {KID_EMOJI.map((e) => (
            <button key={e} role="radio" aria-checked={e === emoji} aria-label={e} onClick={() => setEmoji(e)}
              style={{ fontSize: 28, height: 44, borderRadius: 10, background: e === emoji ? "var(--fill-3)" : "none", outline: e === emoji ? "2px solid var(--blue)" : "none" }}>{e}</button>
          ))}
        </div>
        <div className="hstack gap-12 mt-16" role="radiogroup" aria-label="Color" style={{ justifyContent: "center" }}>
          {KID_COLORS.map((c) => (
            <button key={c} role="radio" aria-checked={c === color} aria-label={c} onClick={() => setColor(c)}
              style={{ width: 30, height: 30, borderRadius: "50%", background: `var(--${c})`, boxShadow: c === color ? `0 0 0 3px var(--bg), 0 0 0 5px var(--${c})` : "none" }} />
          ))}
        </div>
      </section>
      <section>
        <div className="section-header"><span className="caps">Weekly Allowance</span></div>
        <div className="card card-pad stack gap-16">
          <div className="hstack between">
            <button className="icon-circle" style={{ width: 44, height: 44 }} onClick={() => setAllowance(Math.max(0, allowance - 1))} aria-label="Less">−</button>
            <div className="rounded-num t-title1" aria-live="polite">{allowance ? moneySmart(Math.round(allowance * 100)) : "None"}</div>
            <button className="icon-circle" style={{ width: 44, height: 44 }} onClick={() => setAllowance(allowance + 1)} aria-label="More">+</button>
          </div>
          {allowance > 0 && (
            <Segmented label="Pay day" value={String(day)} onChange={(v) => setDay(Number(v))} options={DAYS.map((d, i) => ({ value: String(i), label: d.slice(0, 2) }))} />
          )}
        </div>
        <p className="section-footer">{allowance > 0 ? `Added automatically every ${DAYS[day]}day, starting this week.` : "No automatic allowance."}</p>
      </section>
      <section>
        <div className="section-header"><span className="caps">Split New Money</span></div>
        <div className="card card-pad stack gap-12">
          <div className="hstack" style={{ gap: 2, height: 30, borderRadius: 8, overflow: "hidden" }} aria-label={`Spend ${split[0]}%, Save ${split[1]}%, Give ${split[2]}%`}>
            {[["Spend", "blue"], ["Save", "green"], ["Give", "pink"]].map(([l, c], i) => split[i] > 0 && (
              <div key={l} style={{ flex: split[i], background: `var(--${c})`, color: "#fff", height: "100%", display: "grid", placeItems: "center", fontSize: 12, fontWeight: 600 }}>{split[i] >= 15 ? `${l} ${split[i]}%` : ""}</div>
            ))}
          </div>
          <div className="chip-row" style={{ margin: 0, padding: 0 }}>
            {SPLITS.map((s) => (
              <button key={s.label} className="chip" aria-pressed={s.v.join() === split.join()} onClick={() => setSplit(s.v)}>{s.label}</button>
            ))}
          </div>
        </div>
      </section>
      {err && <p className="c-red center t-subhead" role="alert" style={{ margin: 0 }}>{err}</p>}
    </div>
  );
}

/** Everything a grown-up manages for one child. */
export function GrownUps({ kid, onClose }: { kid: KidState; onClose: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const [view, setView] = useState<"main" | "edit">("main");
  const [pending, start] = useTransition();
  const [goal, setGoal] = useState({ name: "", emoji: GOAL_EMOJI[0], price: "" });
  const [chore, setChore] = useState({ name: "", emoji: CHORE_EMOJI[0], reward: "0.50" });
  const [gift, setGift] = useState("");
  const [giftJar, setGiftJar] = useState<"split" | "spend" | "save" | "give">("split");
  const dollars = (c: number) => (c / 100).toFixed(2).replace(/\.00$/, "");
  const [jars, setJars] = useState({ spend: dollars(kid.jars.spend), save: dollars(kid.jars.save), give: dollars(kid.jars.give) });
  const jarCents = { spend: Math.round(parseFloat(jars.spend || "0") * 100), save: Math.round(parseFloat(jars.save || "0") * 100), give: Math.round(parseFloat(jars.give || "0") * 100) };
  const jarsChanged = jarCents.spend !== kid.jars.spend || jarCents.save !== kid.jars.save || jarCents.give !== kid.jars.give;
  const run = (fn: () => Promise<unknown>, msg?: string) => start(async () => { try { await fn(); if (msg) toast(msg); } catch (e) { toast(e instanceof Error ? e.message : "Error"); } });

  if (view === "edit") return <KidForm kid={kid} onDone={() => setView("main")} />;

  return (
    <div className="stack gap-24">
      <div className="sheet-head" style={{ margin: "-4px calc(-1 * var(--gutter)) 0" }}>
        <button className="nav-btn" onClick={() => setView("edit")}>Edit</button>
        <h2>{kid.name}&rsquo;s Money</h2>
        <button className="nav-btn strong" onClick={onClose}>Done</button>
      </div>

      {kid.pending.length > 0 && (
        <section>
          <div className="section-header"><span className="caps">Waiting for You</span></div>
          <PendingList entries={kid.pending} names={{}} />
        </section>
      )}

      <section>
        <div className="section-header"><span className="caps">Jar Balances</span></div>
        <div className="list">
          {([["spend", "Spend", "🛍️"], ["save", "Save", "🐷"], ["give", "Give", "💝"]] as const).map(([k, label, emoji]) => (
            <div className="field" key={k}>
              <label htmlFor={`jar-${k}`}><span aria-hidden style={{ marginRight: 8 }}>{emoji}</span>{label}</label>
              <span className="c-2" aria-hidden style={{ marginLeft: "auto" }}>$</span>
              <input id={`jar-${k}`} inputMode="decimal" value={jars[k]} style={{ flex: "0 0 84px", textAlign: "left" }}
                onChange={(e) => setJars({ ...jars, [k]: e.target.value.replace(/[^0-9.]/g, "") })} onFocus={(e) => e.target.select()} />
            </div>
          ))}
        </div>
        {jarsChanged && (
          <button className="btn mt-8" disabled={pending} onClick={() => run(() => setKidJars(kid.id, jarCents), "Jars updated")}>
            Save Jar Balances
          </button>
        )}
        <p className="section-footer">Type what&rsquo;s in each jar right now, like savings from before the app. The split isn&rsquo;t used here.</p>
      </section>

      <section>
        <div className="section-header"><span className="caps">Add or Take Out Money</span></div>
        <div className="card card-pad stack gap-12">
          <label className="search" style={{ height: 44 }}>
            <span aria-hidden>$</span><span className="sr-only">Amount</span>
            <input inputMode="decimal" placeholder="0.00" value={gift} onChange={(e) => setGift(e.target.value.replace(/[^0-9.]/g, ""))} />
          </label>
          <Segmented label="Which jar" value={giftJar} onChange={setGiftJar}
            options={[{ value: "split", label: "Split" }, { value: "spend", label: "Spend" }, { value: "save", label: "Save" }, { value: "give", label: "Give" }]} />
          <div className="grid-2">
            <button className="btn small" style={{ height: 44, width: "100%" }} disabled={pending || !parseFloat(gift)}
              onClick={() => run(async () => { await kidMoney(kid.id, { direction: "in", cents: Math.round(parseFloat(gift) * 100), title: "From a grown-up", emoji: "💝", byParent: true, jar: giftJar === "split" ? undefined : giftJar }); setGift(""); }, "Added")}>Add</button>
            <button className="btn small secondary" style={{ height: 44, width: "100%" }} disabled={pending || !parseFloat(gift) || giftJar === "split"}
              onClick={() => run(async () => { await kidMoney(kid.id, { direction: "out", cents: Math.round(parseFloat(gift) * 100), title: giftJar === "give" ? "Gave it away" : "Spent", emoji: giftJar === "give" ? "💝" : "🛍️", byParent: true, jar: giftJar === "split" ? "spend" : giftJar }); setGift(""); }, "Taken out")}>Take Out</button>
          </div>
          <p className="t-footnote c-2" style={{ margin: 0 }}>
            {giftJar === "split" ? `Split ${kid.split_spend}% Spend · ${kid.split_save}% Save · ${kid.split_give}% Give. Pick a jar to take money out.` : `Goes straight into ${giftJar[0].toUpperCase() + giftJar.slice(1)}, no split.`}
          </p>
        </div>
      </section>

      <section>
        <div className="section-header"><span className="caps">Saving For</span></div>
        <ul className="list">
          {kid.goals.map((g) => (
            <li key={g.id}>
              <div className="row">
                <span style={{ fontSize: 26 }} aria-hidden>{g.emoji}</span>
                <div className="row-main"><div className="row-title">{g.name}</div><div className="row-sub">{moneySmart(Math.min(kid.jars.save, g.target_cents))} of {moneySmart(g.target_cents)}</div></div>
                {kid.jars.save >= g.target_cents && (
                  <button className="btn small" onClick={() => run(() => completeGoal(kid.id, g.id), `🎉 ${kid.name} bought ${g.name}!`)}>Bought It</button>
                )}
                <button className="nav-btn" aria-label={`Remove ${g.name}`} onClick={() => run(() => deleteGoal(kid.id, g.id))}><Trash size={18} color="var(--red)" /></button>
              </div>
            </li>
          ))}
          <li>
            <div className="row" style={{ flexWrap: "wrap" }}>
              <select aria-label="Goal picture" value={goal.emoji} onChange={(e) => setGoal({ ...goal, emoji: e.target.value })} style={{ fontSize: 24, border: 0, background: "none" }}>
                {GOAL_EMOJI.map((e) => <option key={e}>{e}</option>)}
              </select>
              <input aria-label="Goal name" placeholder="New goal, like a bike" value={goal.name} onChange={(e) => setGoal({ ...goal, name: e.target.value })} className="grow" style={{ border: 0, outline: 0, background: "none", minWidth: 120 }} />
              <input aria-label="Goal price" inputMode="decimal" placeholder="$ price" value={goal.price} onChange={(e) => setGoal({ ...goal, price: e.target.value.replace(/[^0-9.]/g, "") })} style={{ width: 70, border: 0, outline: 0, background: "none", textAlign: "right" }} />
              <button className="nav-btn strong" disabled={!goal.name || !parseFloat(goal.price)}
                onClick={() => run(async () => { await saveGoal(kid.id, { name: goal.name, emoji: goal.emoji, target_cents: Math.round(parseFloat(goal.price) * 100) }); setGoal({ name: "", emoji: GOAL_EMOJI[0], price: "" }); }, "Goal added")}>Add</button>
            </div>
          </li>
        </ul>
      </section>

      <section>
        <div className="section-header"><span className="caps">Chores</span></div>
        <ul className="list">
          {kid.chores.map((c) => (
            <li key={c.id}>
              <div className="row">
                <span style={{ fontSize: 26 }} aria-hidden>{c.emoji}</span>
                <span className="row-main row-title">{c.name}</span>
                <span className="row-value">{moneySmart(c.reward_cents)}</span>
                <button className="nav-btn" aria-label={`Remove ${c.name}`} onClick={() => run(() => deleteChore(kid.id, c.id))}><Trash size={18} color="var(--red)" /></button>
              </div>
            </li>
          ))}
          <li>
            <div className="row" style={{ flexWrap: "wrap" }}>
              <select aria-label="Chore picture" value={chore.emoji} onChange={(e) => setChore({ ...chore, emoji: e.target.value })} style={{ fontSize: 24, border: 0, background: "none" }}>
                {CHORE_EMOJI.map((e) => <option key={e}>{e}</option>)}
              </select>
              <input aria-label="Chore name" placeholder="New chore" value={chore.name} onChange={(e) => setChore({ ...chore, name: e.target.value })} className="grow" style={{ border: 0, outline: 0, background: "none", minWidth: 120 }} />
              <input aria-label="Reward" inputMode="decimal" value={chore.reward} onChange={(e) => setChore({ ...chore, reward: e.target.value.replace(/[^0-9.]/g, "") })} style={{ width: 56, border: 0, outline: 0, background: "none", textAlign: "right" }} />
              <button className="nav-btn strong" disabled={!chore.name}
                onClick={() => run(async () => { await saveChore(kid.id, { name: chore.name, emoji: chore.emoji, reward_cents: Math.round(parseFloat(chore.reward || "0") * 100) }); setChore({ name: "", emoji: CHORE_EMOJI[0], reward: "0.50" }); }, "Chore added")}>Add</button>
            </div>
          </li>
        </ul>
        <p className="section-footer">{kid.name} can tap a chore once a day. You approve it before the money lands.</p>
      </section>

      <div className="list">
        <button className="row destructive" onClick={() => {
          if (confirm(`Remove ${kid.name} and all of their money history? This can't be undone.`)) run(async () => { await deleteKid(kid.id); onClose(); router.push("/kids"); });
        }}>Remove {kid.name}</button>
      </div>
    </div>
  );
}

export function PendingList({ entries, names }: { entries: (KidEntry & { kid_name?: string })[]; names: Record<string, string> }) {
  const [pending, start] = useTransition();
  const toast = useToast();
  return (
    <ul className="list">
      {entries.map((e) => {
        const amt = e.spend_cents + e.save_cents + e.give_cents;
        const who = e.kid_name ?? names[e.kid_id];
        return (
          <li key={e.id}>
            <div className="row" style={{ minHeight: 60 }}>
              <span style={{ fontSize: 28 }} aria-hidden>{e.emoji}</span>
              <div className="row-main">
                <div className="row-title">{e.title}</div>
                <div className="row-sub">{who ? `${who} · ` : ""}<span className="tabular" style={{ color: amt >= 0 ? "var(--green-text)" : "var(--label)", fontWeight: 600 }}>{amt >= 0 ? "+" : "−"}{moneySmart(Math.abs(amt))}</span></div>
              </div>
              <button className="icon-circle" style={{ width: 40, height: 40, background: "color-mix(in srgb, var(--red) 15%, transparent)", color: "var(--red-text)" }}
                aria-label={`Decline ${e.title}`} disabled={pending} onClick={() => start(async () => { await decideKidEntry(e.id, false); toast("Declined"); })}><X size={20} /></button>
              <button className="icon-circle" style={{ width: 40, height: 40, background: "var(--green)", color: "#fff" }}
                aria-label={`Approve ${e.title}`} disabled={pending} onClick={() => start(async () => { await decideKidEntry(e.id, true); toast("Approved"); })}><Check size={20} /></button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
