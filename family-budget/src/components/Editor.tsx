"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { FileText, X } from "lucide-react";
import { Sheet } from "./Sheet";
import { Segmented } from "./Segmented";
import { Glyph } from "./Icon";
import { useAppData } from "./AppData";
import { useToast } from "./Toast";
import { deleteTransaction, saveTransaction, type TxnInputT } from "@/lib/actions";
import { isoDate, money } from "@/lib/format";
import type { Txn } from "@/lib/data";

type Draft = Partial<Txn> & { id?: string };
const Ctx = createContext<{ open: (t?: Draft) => void }>({ open: () => {} });
export const useEditor = () => useContext(Ctx);

export function EditorProvider({ children }: { children: React.ReactNode }) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [isOpen, setOpen] = useState(false);
  const params = useSearchParams();
  const router = useRouter();
  const open = useCallback((t?: Draft) => {
    setDraft(t ?? {});
    setOpen(true);
  }, []);
  useEffect(() => {
    if (params.get("add") === "1") {
      open();
      router.replace(window.location.pathname);
    }
  }, [params, open, router]);
  return (
    <Ctx.Provider value={{ open }}>
      {children}
      <Sheet open={isOpen} onClose={() => setOpen(false)} label={draft?.id ? "Edit transaction" : "New expense"}>
        {draft && <EditorBody key={draft.id ?? "new"} draft={draft} onDone={() => setOpen(false)} />}
      </Sheet>
    </Ctx.Provider>
  );
}

function EditorBody({ draft, onDone }: { draft: Draft; onDone: () => void }) {
  const { categories, members, me, tags: knownTags } = useAppData();
  const toast = useToast();
  const [pending, start] = useTransition();
  const editing = Boolean(draft.id);
  const [kind, setKind] = useState<"expense" | "income">(draft.kind ?? "expense");
  const [amount, setAmount] = useState(draft.amount_cents ? (draft.amount_cents / 100).toFixed(2) : "");
  const [merchant, setMerchant] = useState(draft.merchant ?? "");
  const [categoryId, setCategoryId] = useState<string | null>(draft.category_id ?? null);
  const [date, setDate] = useState(draft.date ?? isoDate());
  const [userId, setUserId] = useState<string | null>(draft.id ? draft.user_id ?? null : me.id);
  const [tags, setTags] = useState<string[]>(draft.tags ?? []);
  const [notes, setNotes] = useState(draft.notes ?? "");
  const [error, setError] = useState("");
  const [showReceipt, setShowReceipt] = useState(false);

  const cents = Math.round(parseFloat(amount || "0") * 100);
  const canSave = cents > 0 && merchant.trim().length > 0;
  const cats = categories.filter((c) => c.kind === kind);

  function save() {
    if (!canSave) {
      setError(cents > 0 ? "Where was this?" : "Enter an amount.");
      return;
    }
    const input: TxnInputT = {
      id: draft.id, date, merchant: merchant.trim(), amount_cents: cents, kind, category_id: categoryId,
      notes, tags, user_id: userId, due_date: draft.due_date ?? null,
    };
    start(async () => {
      try {
        await saveTransaction(input);
        toast(editing ? "Saved" : `Added ${money(cents)}`);
        onDone();
      } catch (e) {
        setError(e instanceof Error ? e.message : "Couldn't save.");
      }
    });
  }

  function remove() {
    if (!draft.id) return;
    const snapshot: TxnInputT = {
      id: draft.id, date: draft.date!, merchant: draft.merchant!, amount_cents: draft.amount_cents!, kind: draft.kind!,
      category_id: draft.category_id ?? null, notes: draft.notes ?? "", tags: draft.tags ?? [], source: (draft.source as "manual") ?? "manual",
      doc_type: draft.doc_type ?? null, receipt_id: draft.receipt_id ?? null, line_items: draft.line_items ?? null,
      due_date: draft.due_date ?? null, user_id: draft.user_id ?? null,
    };
    start(async () => {
      await deleteTransaction(draft.id!);
      onDone();
      toast({ text: "Deleted", action: { label: "Undo", run: () => void saveTransaction(snapshot) } });
    });
  }

  return (
    <div className="stack gap-24">
      <div className="sheet-head" style={{ margin: "-4px calc(-1 * var(--gutter)) 0", padding: "0 8px" }}>
        <button className="nav-btn" onClick={onDone}>Cancel</button>
        <h2>{editing ? "Edit" : kind === "income" ? "New Income" : "New Expense"}</h2>
        <button className="nav-btn strong" onClick={save} disabled={pending} aria-disabled={!canSave}>{editing ? "Done" : "Add"}</button>
      </div>

      <Segmented label="Type" value={kind} onChange={(v) => { setKind(v); setCategoryId(null); }}
        options={[{ value: "expense", label: "Expense" }, { value: "income", label: "Income" }]} />

      <label className="stack center" style={{ gap: 4 }}>
        <span className="sr-only">Amount in dollars</span>
        <div className="hstack" style={{ justifyContent: "center", gap: 2 }}>
          <span className="rounded-num" style={{ fontSize: 40, fontWeight: 600, color: amount ? "var(--label)" : "var(--label-3)" }}>$</span>
          <input
            className="rounded-num"
            inputMode="decimal"
            autoFocus={!editing}
            placeholder="0"
            value={amount}
            onChange={(e) => { setError(""); setAmount(e.target.value.replace(/[^0-9.]/g, "").replace(/(\..*)\./g, "$1").replace(/(\.\d{2})\d+/, "$1")); }}
            style={{ fontSize: 56, fontWeight: 700, border: 0, outline: 0, background: "none", width: `${Math.max(1, amount.length || 1) * 0.62}em`, minWidth: "1ch", maxWidth: "80vw", textAlign: "left", color: kind === "income" ? "var(--green-text)" : "var(--label)", letterSpacing: -1 }}
          />
        </div>
      </label>

      <div className="list">
        <div className="field">
          <label htmlFor="ed-merchant">{kind === "income" ? "From" : "Where"}</label>
          <input id="ed-merchant" placeholder={kind === "income" ? "Employer, person…" : "Store or company"} value={merchant}
            onChange={(e) => { setError(""); setMerchant(e.target.value); }} autoComplete="off" enterKeyHint="done" />
        </div>
        <div className="field">
          <label htmlFor="ed-date">Date</label>
          <input id="ed-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} max="2100-01-01" />
        </div>
        {members.length > 1 && (
          <div className="field">
            <label htmlFor="ed-who">{kind === "income" ? "Earned by" : "Paid by"}</label>
            <select id="ed-who" value={userId ?? ""} onChange={(e) => setUserId(e.target.value || null)}>
              {members.map((m) => <option key={m.id} value={m.id}>{m.id === me.id ? `${m.name} (me)` : m.name}</option>)}
              <option value="">Shared</option>
            </select>
          </div>
        )}
      </div>

      <section>
        <div className="section-header"><span className="caps">Category</span></div>
        <CategoryPicker categories={cats} value={categoryId} onChange={setCategoryId} />
      </section>

      <section>
        <div className="section-header"><span className="caps">Tags</span></div>
        <TagInput value={tags} onChange={setTags} suggestions={knownTags} />
      </section>

      <div className="list">
        <div className="field" style={{ alignItems: "flex-start" }}>
          <textarea aria-label="Notes" placeholder="Notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} />
        </div>
      </div>

      {draft.receipt_id && (
        <section>
          <div className="section-header"><span className="caps">{draft.doc_type === "bill" ? "Bill" : "Receipt"}</span></div>
          <div className="list">
            <button className="row with-icon" onClick={() => setShowReceipt(true)}>
              <span className="glyph" style={{ background: "var(--gray)" }}><FileText size={18} aria-hidden /></span>
              <span className="row-main row-title">View {draft.doc_type === "bill" ? "bill" : "receipt"}</span>
            </button>
            {(draft.line_items ?? []).map((li, i) => (
              <div className="row" key={i}>
                <span className="row-main row-sub" style={{ color: "var(--label)" }}>{li.description}</span>
                <span className="row-value">{money(Math.round(li.amount * 100))}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      {error && <p className="c-red t-subhead center" role="alert" style={{ margin: 0 }}>{error}</p>}

      {editing && (
        <div className="list">
          <button className="row destructive" onClick={remove} disabled={pending}>Delete Transaction</button>
        </div>
      )}

      {showReceipt && draft.receipt_id && <ReceiptViewer id={draft.receipt_id} onClose={() => setShowReceipt(false)} />}
    </div>
  );
}

export function ReceiptViewer({ id, onClose }: { id: string; onClose: () => void }) {
  const [isPdf, setPdf] = useState(false);
  useEffect(() => {
    fetch(`/api/receipts/${id}`, { method: "HEAD" }).then((r) => setPdf(r.headers.get("content-type") === "application/pdf")).catch(() => {});
  }, [id]);
  return (
    <div role="dialog" aria-modal="true" aria-label="Receipt" onClick={onClose}
      style={{ position: "fixed", inset: 0, zIndex: 90, background: "rgba(0,0,0,.92)", display: "grid", placeItems: "center", padding: "calc(var(--safe-top) + 56px) 16px 24px", animation: "fade-in .25s" }}>
      <button className="icon-circle" onClick={onClose} aria-label="Close" style={{ position: "fixed", top: "calc(var(--safe-top) + 12px)", right: 16, background: "rgba(255,255,255,.18)", color: "#fff" }}>
        <X size={18} aria-hidden />
      </button>
      {isPdf ? (
        <iframe src={`/api/receipts/${id}`} title="Bill" style={{ width: "100%", height: "100%", border: 0, borderRadius: 12, background: "#fff" }} />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`/api/receipts/${id}`} alt="Receipt photo" style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain", borderRadius: 12 }} />
      )}
    </div>
  );
}

export function CategoryPicker({ categories, value, onChange }: {
  categories: { id: string; name: string; icon: string; color: string }[];
  value: string | null;
  onChange: (id: string) => void;
}) {
  return (
    <div role="radiogroup" aria-label="Category"
      style={{ display: "grid", gridAutoFlow: "column", gridTemplateRows: "repeat(2, auto)", gridAutoColumns: "80px", gap: "14px 4px", overflowX: "auto", padding: "4px var(--gutter) 6px", margin: "0 calc(-1 * var(--gutter))", scrollbarWidth: "none" }}>
      {categories.map((c) => {
        const on = c.id === value;
        return (
          <button key={c.id} role="radio" aria-checked={on} onClick={() => onChange(c.id)} className="stack" style={{ alignItems: "center", gap: 6 }}>
            <span style={{ borderRadius: 14, padding: 3, boxShadow: on ? `0 0 0 2.5px var(--${c.color})` : "none", transition: "box-shadow .15s" }}>
              <Glyph icon={c.icon} color={c.color} size="lg" />
            </span>
            <span className="t-caption2" style={{ textAlign: "center", lineHeight: 1.2, color: on ? "var(--label)" : "var(--label-2)", fontWeight: on ? 600 : 400, maxWidth: 78, minHeight: "2.4em" }}>
              {c.name}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function TagInput({ value, onChange, suggestions }: { value: string[]; onChange: (t: string[]) => void; suggestions: string[] }) {
  const [text, setText] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const add = (t: string) => {
    const clean = t.trim().toLowerCase().replace(/^#/, "").replace(/\s+/g, "-").slice(0, 30);
    if (clean && !value.includes(clean)) onChange([...value, clean]);
    setText("");
  };
  const shown = useMemo(
    () => suggestions.filter((s) => !value.includes(s) && (!text || s.startsWith(text.toLowerCase()))).slice(0, 8),
    [suggestions, value, text],
  );
  return (
    <div className="stack gap-8">
      <div className="card" style={{ padding: "8px 12px", display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center", minHeight: 44 }} onClick={() => input.current?.focus()}>
        {value.map((t) => (
          <span key={t} className="chip tag">
            #{t}
            <button aria-label={`Remove tag ${t}`} onClick={(e) => { e.stopPropagation(); onChange(value.filter((x) => x !== t)); }} style={{ display: "grid", color: "inherit" }}>
              <X size={14} aria-hidden />
            </button>
          </span>
        ))}
        <input ref={input} value={text} placeholder={value.length ? "" : "Add a tag, like vacation"} aria-label="Add tag"
          onChange={(e) => (e.target.value.endsWith(",") || e.target.value.endsWith(" ")) && e.target.value.trim() ? add(e.target.value.slice(0, -1)) : setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") { e.preventDefault(); add(text); }
            if (e.key === "Backspace" && !text && value.length) onChange(value.slice(0, -1));
          }}
          onBlur={() => text && add(text)}
          style={{ flex: 1, minWidth: 120, border: 0, outline: 0, background: "none", fontSize: 17, height: 28 }} enterKeyHint="done" />
      </div>
      {shown.length > 0 && (
        <div className="chip-row">
          {shown.map((s) => <button key={s} className="chip" onClick={() => add(s)} style={{ height: 28, fontSize: 14 }}>#{s}</button>)}
        </div>
      )}
    </div>
  );
}
