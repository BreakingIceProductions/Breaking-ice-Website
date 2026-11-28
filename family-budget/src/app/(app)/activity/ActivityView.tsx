"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { Plus, Search, X, FileText, ReceiptText, Upload, CircleX } from "lucide-react";
import { Page } from "@/components/Page";
import { useAppData } from "@/components/AppData";
import { useEditor } from "@/components/Editor";
import { Glyph } from "@/components/Icon";
import { SwipeRow } from "@/components/SwipeRow";
import { useToast } from "@/components/Toast";
import { deleteTransaction, saveTransaction } from "@/lib/actions";
import { money, moneyWhole, monthLabel, relativeDay } from "@/lib/format";
import type { Txn } from "@/lib/data";

interface Filters { q: string; cat?: string; who?: string; type?: string; m?: string }

export function ActivityView({ txns, filters }: { txns: Txn[]; filters: Filters }) {
  const { categories, members, tags } = useAppData();
  const { open } = useEditor();
  const toast = useToast();
  const router = useRouter();
  const path = usePathname();
  const [q, setQ] = useState(filters.q);
  const [pending, start] = useTransition();

  const push = (next: Partial<Filters>) => {
    const merged = { ...filters, q, ...next };
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(merged)) if (v) sp.set(k, v);
    start(() => router.replace(`${path}${sp.size ? `?${sp}` : ""}`, { scroll: false }));
  };

  useEffect(() => {
    if (q === filters.q) return;
    const t = setTimeout(() => push({ q }), 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const groups = useMemo(() => {
    const map = new Map<string, { spent: number; income: number; items: Txn[] }>();
    for (const t of txns) {
      const k = t.date.slice(0, 7);
      const g = map.get(k) ?? { spent: 0, income: 0, items: [] };
      g.items.push(t);
      if (t.kind === "expense") g.spent += t.amount_cents; else g.income += t.amount_cents;
      map.set(k, g);
    }
    return [...map.entries()];
  }, [txns]);

  const activeCat = categories.find((c) => c.id === filters.cat);
  const hasFilter = Boolean(filters.q || filters.cat || filters.who || filters.type || filters.m);
  const total = txns.filter((t) => t.kind === "expense").reduce((a, t) => a + t.amount_cents, 0);

  return (
    <Page
      title="Activity"
      trailing={
        <>
          <Link href="/import" className="nav-btn" aria-label="Import from a bank CSV"><Upload size={21} /></Link>
          <button className="nav-btn" aria-label="Add expense" onClick={() => open()}><Plus size={26} /></button>
        </>
      }
    >
      <div className="stack gap-12" style={{ marginBottom: 16 }}>
        <label className="search">
          <Search size={17} aria-hidden />
          <span className="sr-only">Search</span>
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search stores, tags, amounts, months" enterKeyHint="search" />
          {q && <button onClick={() => setQ("")} aria-label="Clear search" style={{ display: "grid", color: "var(--label-3)" }}><CircleX size={18} fill="currentColor" stroke="var(--bg)" /></button>}
        </label>
        <div className="chip-row" role="toolbar" aria-label="Filters">
          {filters.m && (
            <button className="chip" aria-pressed onClick={() => push({ m: undefined })}>{monthLabel(filters.m)} <X size={14} aria-hidden /></button>
          )}
          {activeCat ? (
            <button className="chip" aria-pressed onClick={() => push({ cat: undefined })}>{activeCat.name} <X size={14} aria-hidden /></button>
          ) : null}
          <button className="chip" aria-pressed={filters.type === "receipt"} onClick={() => push({ type: filters.type === "receipt" ? undefined : "receipt" })}>
            <ReceiptText size={15} aria-hidden /> Receipts
          </button>
          <button className="chip" aria-pressed={filters.type === "bill"} onClick={() => push({ type: filters.type === "bill" ? undefined : "bill" })}>
            <FileText size={15} aria-hidden /> Bills
          </button>
          {members.length > 1 && members.map((m) => (
            <button key={m.id} className="chip" aria-pressed={filters.who === m.id} onClick={() => push({ who: filters.who === m.id ? undefined : m.id })}>{m.name}</button>
          ))}
          {!filters.q && tags.slice(0, 6).map((t) => (
            <button key={t} className="chip" onClick={() => setQ(`#${t}`)}>#{t}</button>
          ))}
        </div>
      </div>

      {hasFilter && txns.length > 0 && (
        <p className="t-footnote c-2" style={{ margin: "-4px 4px 12px" }} aria-live="polite">
          {txns.length} {txns.length === 1 ? "result" : "results"} · {money(total)} spent
        </p>
      )}

      <div style={{ opacity: pending ? 0.6 : 1, transition: "opacity .2s" }}>
        {txns.length === 0 ? (
          <div className="empty">
            <div className="glyph xl" style={{ background: "var(--gray)" }}><Search size={30} aria-hidden /></div>
            <h3>{hasFilter ? "No Results" : "No Activity Yet"}</h3>
            <p>{hasFilter ? "Try another word, a store name, an amount like 42.10, or a month." : "Scan a receipt or tap + to add your first expense."}</p>
          </div>
        ) : (
          groups.map(([month, g]) => (
            <section className="section" key={month} aria-label={monthLabel(month)}>
              <div className="section-header" style={{ position: "sticky", top: "calc(var(--safe-top) + 44px)", zIndex: 2, background: "var(--bg)", padding: "8px 4px 7px", margin: "0 -4px" }}>
                <h2 style={{ fontSize: 20 }}>{monthLabel(month, false)}</h2>
                <span className="t-subhead c-2 tabular">{moneyWhole(g.spent)} spent</span>
              </div>
              <ul className="list">
                {g.items.map((t) => (
                  <li key={t.id}>
                    <SwipeRow onDelete={async () => {
                      await deleteTransaction(t.id);
                      toast({ text: `Deleted ${t.merchant}`, action: { label: "Undo", run: () => void saveTransaction({
                        id: t.id, date: t.date, merchant: t.merchant, amount_cents: t.amount_cents, kind: t.kind, category_id: t.category_id, notes: t.notes,
                        tags: t.tags, source: t.source as "manual", doc_type: t.doc_type, receipt_id: t.receipt_id, line_items: t.line_items, due_date: t.due_date, user_id: t.user_id,
                      }) } });
                    }}>
                    <button className="row with-icon" onClick={() => open(t)} style={{ minHeight: 60 }}>
                      <Glyph icon={t.category_icon ?? "Ellipsis"} color={t.category_color ?? "gray"} />
                      <div className="row-main">
                        <div className="row-title">{t.merchant}</div>
                        <div className="row-sub">
                          {[t.category_name ?? "Uncategorized", members.length > 1 ? t.user_name : null, t.tags.length ? t.tags.slice(0, 2).map((x) => `#${x}`).join(" ") : null]
                            .filter(Boolean).join(" · ")}
                        </div>
                      </div>
                      <div style={{ textAlign: "right" }}>
                        <div className="row-value strong" style={{ color: t.kind === "income" ? "var(--green-text)" : undefined }}>
                          {t.kind === "income" ? "+" : ""}{money(t.amount_cents)}
                        </div>
                        <div className="t-footnote c-2 hstack gap-4" style={{ justifyContent: "flex-end" }} suppressHydrationWarning>
                          {t.receipt_id && <ReceiptText size={12} aria-label="Has receipt" />}
                          {relativeDay(t.date)}
                        </div>
                      </div>
                    </button>
                    </SwipeRow>
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}
      </div>
    </Page>
  );
}
