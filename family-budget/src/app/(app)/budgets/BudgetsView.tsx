"use client";

import { useState, useTransition } from "react";
import { ChevronRight, Wand2 } from "lucide-react";
import { Page } from "@/components/Page";
import { Sheet } from "@/components/Sheet";
import { Glyph, Icon } from "@/components/Icon";
import { Ring, RingStack } from "@/components/charts";
import { useToast } from "@/components/Toast";
import { setBudget, suggestBudgets } from "@/lib/actions";
import { moneyWhole, monthLabel } from "@/lib/format";
import type { CategorySpend, Overview } from "@/lib/data";

const tone = (spent: number, budget: number) => (spent > budget ? "red" : spent > budget * 0.85 ? "orange" : "green");

export function BudgetsView({ o, averages }: { o: Overview; averages: Record<string, number> }) {
  const toast = useToast();
  const [editing, setEditing] = useState<CategorySpend | null>(null);
  const [pending, start] = useTransition();
  const budgeted = o.byCategory.filter((c) => c.budget_cents > 0).sort((a, b) => b.spent / b.budget_cents - a.spent / a.budget_cents);
  const unbudgeted = o.byCategory.filter((c) => c.budget_cents === 0).sort((a, b) => b.spent - a.spent);
  const spentInBudgets = budgeted.reduce((a, c) => a + c.spent, 0);
  const daysLeft = o.daily.length - o.dayOfMonth + 1;
  const left = o.budgetTotal - spentInBudgets;
  const over = budgeted.filter((c) => c.spent > c.budget_cents);
  const timePct = o.dayOfMonth / o.daily.length;
  const hasHistory = Object.keys(averages).length > 0;

  function suggest() {
    start(async () => {
      const n = await suggestBudgets(o.month);
      toast(n ? `Set ${n} budgets from your spending` : "Not enough history yet");
    });
  }

  return (
    <Page title="Budgets" eyebrow={monthLabel(o.month)}>
      {o.budgetTotal === 0 ? (
        <section className="card card-pad center" style={{ padding: "32px 24px", marginBottom: 28 }}>
          <div style={{ display: "grid", placeItems: "center", marginBottom: 16 }}>
            <RingStack size={120} rings={[{ value: 0.7, max: 1, color: "green", label: "" }, { value: 0.45, max: 1, color: "orange", label: "" }, { value: 0.25, max: 1, color: "blue", label: "" }]} />
          </div>
          <h2 className="t-title2" style={{ margin: "0 0 8px" }}>Set Monthly Budgets</h2>
          <p className="t-subhead c-2" style={{ margin: "0 auto 20px", maxWidth: 320 }}>
            Give each category a monthly limit. Rings fill as you spend, so you can see at a glance how the month is going.
          </p>
          {hasHistory && (
            <button className="btn" style={{ maxWidth: 320 }} onClick={suggest} disabled={pending}><Wand2 size={20} aria-hidden /> Suggest From My Spending</button>
          )}
          <p className="t-footnote c-2" style={{ margin: "14px 0 0" }}>Or tap a category below to set one.</p>
        </section>
      ) : (
        <section className="section card card-pad" aria-label="Monthly budget overview">
          <div className="hstack gap-16">
            <Ring value={spentInBudgets} max={o.budgetTotal} color={tone(spentInBudgets, o.budgetTotal)} size={128} stroke={16}>
              <div>
                <div className="t-title3 tabular">{Math.round((spentInBudgets / o.budgetTotal) * 100)}%</div>
                <div className="t-caption2 c-2">used</div>
              </div>
            </Ring>
            <div className="grow stack gap-8">
              <div>
                <div className="t-footnote c-2">{left >= 0 ? "Left to Spend" : "Over Budget"}</div>
                <div className="rounded-num" style={{ fontSize: 30, fontWeight: 700, color: left >= 0 ? undefined : "var(--red-text)" }}>{moneyWhole(Math.abs(left))}</div>
                <div className="t-footnote c-2">of {moneyWhole(o.budgetTotal)}</div>
              </div>
              {left > 0 && daysLeft > 0 && (
                <div className="t-footnote" style={{ padding: "6px 10px", borderRadius: 8, background: "var(--fill-4)" }}>
                  <strong className="tabular">{moneyWhole(left / daysLeft)}</strong> <span className="c-2">a day for {daysLeft} more {daysLeft === 1 ? "day" : "days"}</span>
                </div>
              )}
            </div>
          </div>
          {/* Time marker: how far through the month vs how much is spent */}
          <div className="mt-16" aria-label={`${Math.round(timePct * 100)}% of the month has passed`}>
            <div style={{ position: "relative", height: 8, borderRadius: 4, background: "var(--fill-3)" }}>
              <div style={{ position: "absolute", inset: 0, width: `${Math.min(100, (spentInBudgets / o.budgetTotal) * 100)}%`, borderRadius: 4, background: `var(--${tone(spentInBudgets, o.budgetTotal)})` }} />
              <div style={{ position: "absolute", top: -4, bottom: -4, left: `${timePct * 100}%`, width: 2, background: "var(--label)", borderRadius: 1 }} />
            </div>
            <div className="hstack between t-caption c-2 mt-8">
              <span>Spent</span>
              <span>Today · day {o.dayOfMonth} of {o.daily.length}</span>
            </div>
          </div>
          {over.length > 0 && (
            <p className="t-footnote" style={{ margin: "12px 0 0", color: "var(--red-text)" }}>
              {over.map((c) => c.name).join(", ")} {over.length === 1 ? "is" : "are"} over budget.
            </p>
          )}
        </section>
      )}

      {budgeted.length > 0 && (
        <section className="section">
          <div className="section-header">
            <h2>Categories</h2>
            {hasHistory && <button onClick={suggest} disabled={pending}>Auto-Fill</button>}
          </div>
          <ul className="list">
            {budgeted.map((c) => {
              const remaining = c.budget_cents - c.spent;
              return (
                <li key={c.id}>
                  <button className="row" onClick={() => setEditing(c)} style={{ minHeight: 68, "--sep-inset": "76px" } as React.CSSProperties}>
                    <Ring value={c.spent} max={c.budget_cents} color={c.color} size={46} stroke={6}>
                      <span style={{ color: `var(--${c.color})`, display: "grid" }}><Icon name={c.icon} size={18} /></span>
                    </Ring>
                    <div className="row-main">
                      <div className="row-title">{c.name}</div>
                      <div className="row-sub">{moneyWhole(c.spent)} of {moneyWhole(c.budget_cents)}</div>
                    </div>
                    <div style={{ textAlign: "right" }}>
                      <div className="t-headline tabular" style={{ color: remaining < 0 ? "var(--red-text)" : undefined }}>{moneyWhole(Math.abs(remaining))}</div>
                      <div className="t-footnote c-2">{remaining < 0 ? "over" : "left"}</div>
                    </div>
                    <ChevronRight size={16} className="chev" aria-hidden />
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section className="section">
        <div className="section-header"><span className="caps">{budgeted.length ? "No Budget Set" : "Categories"}</span></div>
        <ul className="list">
          {unbudgeted.map((c) => (
            <li key={c.id}>
              <button className="row with-icon" onClick={() => setEditing(c)}>
                <Glyph icon={c.icon} color={c.color} />
                <span className="row-main row-title">{c.name}</span>
                {c.spent > 0 && <span className="row-value">{moneyWhole(c.spent)} spent</span>}
                <span className="t-subhead c-tint">Set</span>
              </button>
            </li>
          ))}
        </ul>
        <p className="section-footer">Budgets reset at the start of each month.</p>
      </section>

      <Sheet open={Boolean(editing)} onClose={() => setEditing(null)} label="Set budget">
        {editing && <BudgetEditor c={editing} avg={averages[editing.id] ?? 0} onDone={() => setEditing(null)} />}
      </Sheet>
    </Page>
  );
}

function BudgetEditor({ c, avg, onDone }: { c: CategorySpend; avg: number; onDone: () => void }) {
  const toast = useToast();
  const [value, setValue] = useState(c.budget_cents ? String(c.budget_cents / 100) : "");
  const [pending, start] = useTransition();
  const cents = Math.round(parseFloat(value || "0") * 100);
  const presets = [...new Set([avg, c.spent].filter((v) => v > 0).map((v) => Math.ceil(v / 2500) * 2500))].slice(0, 2);
  const save = (amount: number) =>
    start(async () => {
      await setBudget(c.id, amount);
      toast(amount ? `${c.name}: ${moneyWhole(amount)} a month` : `Removed ${c.name} budget`);
      onDone();
    });
  return (
    <div className="stack gap-24">
      <div className="sheet-head" style={{ margin: "-4px calc(-1 * var(--gutter)) 0" }}>
        <button className="nav-btn" onClick={onDone}>Cancel</button>
        <h2>{c.name}</h2>
        <button className="nav-btn strong" onClick={() => save(cents)} disabled={pending}>Save</button>
      </div>
      <div className="center stack gap-8" style={{ alignItems: "center" }}>
        <Glyph icon={c.icon} color={c.color} size="xl" />
        <label className="hstack" style={{ justifyContent: "center" }}>
          <span className="sr-only">Monthly budget</span>
          <span className="rounded-num" style={{ fontSize: 34, fontWeight: 600, color: "var(--label-2)" }}>$</span>
          <input className="rounded-num" inputMode="decimal" autoFocus placeholder="0" value={value} onChange={(e) => setValue(e.target.value.replace(/[^0-9.]/g, ""))}
            style={{ fontSize: 52, fontWeight: 700, border: 0, outline: 0, background: "none", width: `${Math.max(value.length, 1) * 0.62}em` }} />
        </label>
        <div className="t-subhead c-2">per month</div>
      </div>
      <div className="hstack gap-8" style={{ justifyContent: "center", flexWrap: "wrap" }}>
        {[-5000, -1000, 1000, 5000].map((d) => (
          <button key={d} className="chip" onClick={() => setValue(String(Math.max(0, cents + d) / 100))}>{d > 0 ? "+" : "−"}{moneyWhole(Math.abs(d))}</button>
        ))}
      </div>
      {(avg > 0 || c.spent > 0) && (
        <div className="list">
          {avg > 0 && <div className="row"><span className="row-main">Usual month (3-month average)</span><span className="row-value">{moneyWhole(avg)}</span></div>}
          {c.spent > 0 && <div className="row"><span className="row-main">Spent this month</span><span className="row-value">{moneyWhole(c.spent)}</span></div>}
        </div>
      )}
      {presets.length > 0 && (
        <div className="stack gap-8">
          {presets.map((p) => <button key={p} className="btn secondary" onClick={() => save(p)} disabled={pending}>Use {moneyWhole(p)}</button>)}
        </div>
      )}
      {c.budget_cents > 0 && <button className="btn destructive" onClick={() => save(0)} disabled={pending}>Remove Budget</button>}
    </div>
  );
}
