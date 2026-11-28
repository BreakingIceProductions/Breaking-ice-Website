"use client";

import { useState } from "react";
import Link from "next/link";
import { Plus, ChevronRight } from "lucide-react";
import { Page } from "@/components/Page";
import { Sheet } from "@/components/Sheet";
import { Ring } from "@/components/charts";
import { moneySmart } from "@/lib/format";
import type { KidState } from "@/lib/kids";
import { GrownUps, KidForm, PendingList } from "./KidSettings";

export function KidsView({ kids }: { kids: KidState[] }) {
  const [adding, setAdding] = useState(false);
  const [managing, setManaging] = useState<string | null>(null);
  const pending = kids.flatMap((k) => k.pending.map((p) => ({ ...p, kid_name: k.name })));
  const managed = kids.find((k) => k.id === managing);

  return (
    <Page title="Kids" trailing={<button className="nav-btn" aria-label="Add child" onClick={() => setAdding(true)}><Plus size={26} /></button>}>
      {pending.length > 0 && (
        <section className="section">
          <div className="section-header"><h2>Waiting for You</h2></div>
          <PendingList entries={pending} names={{}} />
        </section>
      )}

      {kids.length === 0 ? (
        <div className="card card-pad center" style={{ padding: "36px 24px" }}>
          <div style={{ fontSize: 64 }} aria-hidden>🐷</div>
          <h2 className="t-title2" style={{ margin: "8px 0" }}>Money Jars for Kids</h2>
          <p className="t-subhead c-2" style={{ margin: "0 auto 20px", maxWidth: 320 }}>
            Each child gets Spend, Save and Give jars, a weekly allowance, chores that earn money, and a goal to save toward.
          </p>
          <button className="btn" style={{ maxWidth: 280 }} onClick={() => setAdding(true)}><Plus size={20} aria-hidden /> Add a Child</button>
        </div>
      ) : (
        <section className="section">
          <div className="section-header"><span className="caps">Tap a picture to hand over the phone</span></div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 12 }}>
            {kids.map((k) => {
              const goal = k.goals[0];
              return (
                <div key={k.id} className="card" style={{ overflow: "hidden" }}>
                  <Link href={`/kids/${k.id}`} className="hstack gap-16" style={{ padding: 16, color: "inherit", background: `linear-gradient(135deg, color-mix(in srgb, var(--${k.color}) 22%, var(--bg-secondary)), var(--bg-secondary))` }}>
                    <div style={{ width: 64, height: 64, borderRadius: "50%", background: `var(--${k.color})`, display: "grid", placeItems: "center", fontSize: 36, flex: "none" }} aria-hidden>{k.emoji}</div>
                    <div className="grow">
                      <div className="t-title3">{k.name}</div>
                      <div className="rounded-num" style={{ fontSize: 28, fontWeight: 700 }}>{moneySmart(k.total)}</div>
                    </div>
                    {goal && (
                      <Ring value={k.jars.save} max={goal.target_cents} color="green" size={52} stroke={7} label={`${goal.name}: ${Math.round((Math.min(k.jars.save, goal.target_cents) / goal.target_cents) * 100)}%`}>
                        <span style={{ fontSize: 20 }} aria-hidden>{goal.emoji}</span>
                      </Ring>
                    )}
                  </Link>
                  <div className="grid-2" style={{ gridTemplateColumns: "repeat(3, 1fr)", padding: "0 16px 12px", gap: 8 }}>
                    {([["Spend", "blue", k.jars.spend], ["Save", "green", k.jars.save], ["Give", "pink", k.jars.give]] as const).map(([l, c, v]) => (
                      <div key={l} style={{ padding: "8px 10px", borderRadius: 10, background: `color-mix(in srgb, var(--${c}) 12%, transparent)` }}>
                        <div className="t-caption" style={{ color: `var(--${c === "pink" ? "red" : c}-text, var(--label-2))`, fontWeight: 600 }}>{l}</div>
                        <div className="t-headline tabular">{moneySmart(v)}</div>
                      </div>
                    ))}
                  </div>
                  <button className="row" style={{ borderTop: "0.5px solid var(--separator)" }} onClick={() => setManaging(k.id)}>
                    <span className="row-main c-tint">Allowance, goals &amp; chores</span>
                    {k.pending.length > 0 && <span className="badge">{k.pending.length}</span>}
                    <ChevronRight size={16} className="chev" aria-hidden />
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <Sheet open={adding} onClose={() => setAdding(false)} label="Add child">
        <KidForm onDone={() => setAdding(false)} />
      </Sheet>
      <Sheet open={Boolean(managed)} onClose={() => setManaging(null)} label="Manage child">
        {managed && <GrownUps kid={managed} onClose={() => setManaging(null)} />}
      </Sheet>
    </Page>
  );
}
