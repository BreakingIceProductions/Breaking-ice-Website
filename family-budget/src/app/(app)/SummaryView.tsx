"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, ArrowDownRight, ArrowUpRight, ScanLine, Plus, CalendarClock } from "lucide-react";
import { Page } from "@/components/Page";
import { useAppData } from "@/components/AppData";
import { useEditor } from "@/components/Editor";
import { Glyph } from "@/components/Icon";
import { Bars, CalendarHeat, Donut, NetBars, PaceLine, ProportionBar, Ring } from "@/components/charts";
import { MONTHS_SHORT, money, moneyWhole, monthLabel, parseMonth, relativeDay, shiftMonth } from "@/lib/format";
import type { Overview, Txn } from "@/lib/data";

export function SummaryView({ o, bills, today: todayIso }: { o: Overview; bills: Txn[]; today: string }) {
  const { me } = useAppData();
  const { open } = useEditor();
  const router = useRouter();
  const thisMonth = todayIso.slice(0, 7);
  const isCurrent = o.month === thisMonth;
  const [ty, tm, td] = todayIso.split("-").map(Number);
  const today = new Date(ty, tm - 1, td).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
  const go = (m: string) => router.push(m === thisMonth ? "/" : `/?m=${m}`, { scroll: false });

  const delta = isCurrent ? o.spent - o.prevSpentToDate : o.spent - o.prevSpent;
  const spentCats = o.byCategory.filter((c) => c.spent > 0);
  const top = spentCats.slice(0, 5);
  const otherSum = spentCats.slice(5).reduce((a, c) => a + c.spent, 0);
  const donut = [...top.map((c) => ({ label: c.name, value: c.spent, color: c.color })), ...(otherSum ? [{ label: "Everything else", value: otherSum, color: "gray" }] : [])];
  const monthsWithData = o.months.filter((m) => m.spent > 0);
  const avg = monthsWithData.length ? Math.round(monthsWithData.reduce((a, m) => a + m.spent, 0) / monthsWithData.length) : 0;
  const net = o.income - o.spent;
  // Only spending in categories that have a budget counts against the budget (same as the Budgets tab).
  const spentInBudgets = o.byCategory.filter((c) => c.budget_cents > 0).reduce((a, c) => a + c.spent, 0);
  const budgetPct = o.budgetTotal ? Math.round((spentInBudgets / o.budgetTotal) * 100) : 0;
  const daysLeft = isCurrent ? o.daily.length - o.dayOfMonth + 1 : 0;

  return (
    <Page
      eyebrow={today}
      title="Summary"
      trailing={
        <Link href="/settings" aria-label="Settings and family" className="nav-btn" style={{ padding: 0 }}>
          <span className="avatar" style={{ background: "var(--blue)" }}>{me.name.slice(0, 1).toUpperCase()}</span>
        </Link>
      }
    >
      {/* Month switcher */}
      <div className="hstack between" style={{ marginBottom: 14 }}>
        <button className="icon-circle" onClick={() => go(shiftMonth(o.month, -1))} aria-label="Previous month"><ChevronLeft size={18} /></button>
        <div className="t-headline" aria-live="polite">{monthLabel(o.month)}</div>
        <button className="icon-circle" onClick={() => go(shiftMonth(o.month, 1))} aria-label="Next month" disabled={isCurrent} style={{ opacity: isCurrent ? 0.3 : 1 }}>
          <ChevronRight size={18} />
        </button>
      </div>

      {o.txCount === 0 && isCurrent && o.months.every((m) => m.spent === 0) ? (
        <Welcome onAdd={() => open()} />
      ) : (
        <>
          {/* Hero */}
          <section className="section card card-pad" aria-label="This month">
            <div className="hstack between gap-16">
              <div className="grow">
                <p className="chart-title">{isCurrent ? "Spent So Far" : "Spent"}</p>
                <p className="rounded-num" style={{ fontSize: 40, fontWeight: 700, margin: "2px 0 4px", letterSpacing: -0.5 }}>{moneyWhole(o.spent)}</p>
                {(o.prevSpent > 0 || o.prevSpentToDate > 0) && (
                  <p className="t-footnote" style={{ margin: 0 }}>
                    <span className="hstack gap-4" style={{ display: "inline-flex", padding: "3px 8px 3px 6px", borderRadius: 8, fontWeight: 600,
                      color: delta <= 0 ? "var(--green-text)" : "var(--orange-text)", background: `color-mix(in srgb, var(--${delta <= 0 ? "green" : "orange"}) 14%, transparent)` }}>
                      {delta <= 0 ? <ArrowDownRight size={14} aria-hidden /> : <ArrowUpRight size={14} aria-hidden />}
                      {moneyWhole(Math.abs(delta))}
                    </span>
                    <span className="c-2"> {delta <= 0 ? "less" : "more"} than {isCurrent ? "last month" : MONTHS_SHORT[parseMonth(shiftMonth(o.month, -1)).month - 1]}</span>
                  </p>
                )}
              </div>
              {o.budgetTotal > 0 ? (
                <Link href="/budgets" aria-label={`${budgetPct}% of monthly budget used. Open budgets.`}>
                  <Ring value={spentInBudgets} max={o.budgetTotal} color={budgetPct > 100 ? "red" : budgetPct > 85 ? "orange" : "green"} size={96} stroke={13}>
                    <div>
                      <div className="t-headline tabular" style={{ color: "var(--label)" }}>{budgetPct}%</div>
                      <div className="t-caption2 c-2">of budget</div>
                    </div>
                  </Ring>
                </Link>
              ) : (
                <Link href="/budgets" className="btn small secondary">Set budget</Link>
              )}
            </div>
            <div className="grid-2 mt-16" style={{ borderTop: "0.5px solid var(--separator)", paddingTop: 12 }}>
              <Stat label="Income" value={moneyWhole(o.income)} tone="green" />
              <Stat label={net >= 0 ? "Left Over" : "Overspent"} value={moneyWhole(Math.abs(net))} tone={net >= 0 ? undefined : "red"} />
            </div>
            {isCurrent && o.budgetTotal > spentInBudgets && daysLeft > 0 && (
              <p className="t-footnote c-2" style={{ margin: "10px 0 0" }}>
                You can spend about <strong style={{ color: "var(--label)" }}>{moneyWhole((o.budgetTotal - spentInBudgets) / daysLeft)} a day</strong> for the rest of {monthLabel(o.month, false)} and stay on budget.
              </p>
            )}
          </section>

          <div className="grid-2-lg">
            {/* Pace */}
            <section className="section">
              <div className="section-header"><h2>Spending Pace</h2></div>
              <div className="card chart-card">
                <PaceLine current={o.daily} previous={o.prevDaily} dayOfMonth={o.dayOfMonth} budget={o.budgetTotal || undefined}
                  ariaLabel={`Cumulative spending this month, ${moneyWhole(o.spent)}, compared with last month, ${moneyWhole(o.prevSpent)}.`} />
              </div>
            </section>

            {/* Categories */}
            <section className="section">
              <div className="section-header"><h2>Where It Went</h2><Link href={`/activity?m=${o.month}`}>See All</Link></div>
              <div className="card">
                {donut.length === 0 ? (
                  <p className="empty" style={{ padding: 32 }}>No spending in {monthLabel(o.month, false)}.</p>
                ) : (
                  <>
                    <div className="chart-card" style={{ display: "grid", placeItems: "center" }}>
                      <Donut segments={donut} center={<div><div className="t-caption c-2">Total</div><div className="t-title3 tabular">{moneyWhole(o.spent)}</div></div>} />
                    </div>
                    <ul className="list" style={{ boxShadow: "none", borderRadius: 0 }}>
                      {top.map((c) => (
                        <li key={c.id}>
                          <Link className="row with-icon" href={`/activity?cat=${c.id}&m=${o.month}`}>
                            <Glyph icon={c.icon} color={c.color} />
                            <div className="row-main">
                              <div className="row-title">{c.name}</div>
                              <div className="row-sub">{c.count} {c.count === 1 ? "purchase" : "purchases"} · {Math.round((c.spent / o.spent) * 100)}%</div>
                            </div>
                            <span className="row-value strong">{moneyWhole(c.spent)}</span>
                            <ChevronRight size={16} className="chev" aria-hidden />
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
            </section>
          </div>

          <div className="grid-2-lg">
            <section className="section">
              <div className="section-header"><h2>Last 12 Months</h2></div>
              <div className="card chart-card">
                <p className="chart-title">Average</p>
                <p className="chart-hero">{moneyWhole(avg)}<span className="t-subhead c-2" style={{ fontWeight: 400 }}> / month</span></p>
                <div className="mt-16">
                  <Bars ariaLabel="Spending per month for the last 12 months" average={avg}
                    data={o.months.map((m) => ({ label: MONTHS_SHORT[parseMonth(m.month).month - 1].slice(0, 1), title: monthLabel(m.month), value: m.spent }))} />
                </div>
              </div>
            </section>

            <section className="section">
              <div className="section-header"><h2>Saved Each Month</h2></div>
              <div className="card chart-card">
                <p className="chart-title">Income minus spending</p>
                <p className="chart-hero" style={{ color: o.months.reduce((a, m) => a + m.income - m.spent, 0) >= 0 ? "var(--green-text)" : "var(--red-text)" }}>
                  {moneyWhole(o.months.reduce((a, m) => a + m.income - m.spent, 0))}
                  <span className="t-subhead c-2" style={{ fontWeight: 400 }}> last 12 months</span>
                </p>
                <div className="mt-16">
                  <NetBars ariaLabel="Money saved or overspent each month"
                    data={o.months.map((m) => ({ label: MONTHS_SHORT[parseMonth(m.month).month - 1].slice(0, 1), title: monthLabel(m.month), value: m.income - m.spent }))} />
                </div>
              </div>
            </section>
          </div>

          <div className="grid-2-lg">
            <section className="section">
              <div className="section-header"><h2>Daily Spending</h2></div>
              <div className="card chart-card">
                <CalendarHeat month={o.month} daily={o.daily} />
              </div>
            </section>

            <section className="section">
              <div className="section-header"><h2>By Day of Week</h2></div>
              <div className="card chart-card">
                <p className="chart-title">Busiest day</p>
                <p className="chart-hero">{["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][o.weekday.indexOf(Math.max(...o.weekday))]}</p>
                <p className="chart-sub">Average spending per day, last 12 weeks</p>
                <div className="mt-16">
                  <Bars ariaLabel="Average spending by day of the week" highlightLast={false} height={130}
                    data={o.weekday.map((v, i) => ({ label: ["S", "M", "T", "W", "T", "F", "S"][i], title: ["Sundays", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays"][i], value: v }))} />
                </div>
              </div>
            </section>
          </div>

          <div className="grid-2-lg">
            {o.byPerson.length > 0 && (
              <section className="section">
                <div className="section-header"><h2>Who Spent</h2></div>
                <div className="card chart-card">
                  <ProportionBar segments={o.byPerson.map((p) => ({ label: p.name, value: p.spent, color: p.color }))} />
                  <ul className="list mt-16" style={{ boxShadow: "none", margin: "12px -16px -16px", borderRadius: 0 }}>
                    {o.byPerson.map((p) => (
                      <li key={p.name}>
                        <div className="row with-avatar">
                          <span className="avatar" style={{ background: `var(--${p.color})` }}>{p.name.slice(0, 1)}</span>
                          <span className="row-main row-title">{p.name}</span>
                          <span className="row-value strong">{moneyWhole(p.spent)}</span>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              </section>
            )}

            {o.topMerchants.length > 0 && (
              <section className="section">
                <div className="section-header"><h2>Top Places</h2></div>
                <ul className="list">
                  {o.topMerchants.map((m, i) => (
                    <li key={m.merchant}>
                      <Link className="row" href={`/activity?q=${encodeURIComponent(m.merchant)}`}>
                        <span className="t-headline c-2 tabular" style={{ width: 18 }}>{i + 1}</span>
                        <div className="row-main">
                          <div className="row-title">{m.merchant}</div>
                          <div className="row-sub">{m.count} {m.count === 1 ? "visit" : "visits"}</div>
                        </div>
                        <span className="row-value strong">{moneyWhole(m.spent)}</span>
                        <ChevronRight size={16} className="chev" aria-hidden />
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>

          {bills.length > 0 && (
            <section className="section">
              <div className="section-header"><h2>Bills Coming Up</h2></div>
              <ul className="list">
                {bills.map((b) => (
                  <li key={b.id}>
                    <button className="row with-icon" onClick={() => open(b)}>
                      <span className="glyph" style={{ background: "var(--orange)" }}><CalendarClock size={18} aria-hidden /></span>
                      <div className="row-main">
                        <div className="row-title">{b.merchant}</div>
                        <div className="row-sub">Due {relativeDay(b.due_date!)}</div>
                      </div>
                      <span className="row-value strong">{money(b.amount_cents)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </Page>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "green" | "red" }) {
  return (
    <div>
      <div className="t-footnote c-2">{label}</div>
      <div className="t-title3 tabular" style={{ color: tone ? `var(--${tone}-text)` : undefined }}>{value}</div>
    </div>
  );
}

function Welcome({ onAdd }: { onAdd: () => void }) {
  return (
    <section className="card card-pad center" style={{ padding: "36px 24px" }}>
      <div className="glyph xl" style={{ background: "var(--blue)", margin: "0 auto 16px" }}><ScanLine size={30} aria-hidden /></div>
      <h2 className="t-title2" style={{ margin: "0 0 8px" }}>Let&rsquo;s get started</h2>
      <p className="t-subhead c-2" style={{ margin: "0 auto 22px", maxWidth: 320 }}>
        Snap a picture of any receipt or bill. It&rsquo;s read, sorted and tagged for you automatically.
      </p>
      <div className="stack gap-8" style={{ maxWidth: 320, margin: "0 auto" }}>
        <Link href="/scan" className="btn"><ScanLine size={20} aria-hidden /> Scan a Receipt</Link>
        <button className="btn secondary" onClick={onAdd}><Plus size={20} aria-hidden /> Add by Hand</button>
        <Link href="/import" className="btn plain">Import a bank CSV</Link>
      </div>
    </section>
  );
}
