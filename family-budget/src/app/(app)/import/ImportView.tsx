"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, FileSpreadsheet, Sparkles } from "lucide-react";
import { Page } from "@/components/Page";
import { Glyph } from "@/components/Icon";
import { useAppData } from "@/components/AppData";
import { useToast } from "@/components/Toast";
import { importTransactions, suggestImportCategories } from "@/lib/actions";
import { money } from "@/lib/format";

type Mapping = { date: number; desc: number; amount: number; debit: number; credit: number };

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((c) => c.trim())) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim())) rows.push(row);
  return rows;
}

const MONTH = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
function parseDate(s: string): string | null {
  const t = s.trim();
  let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
  if (m) { const y = m[3].length === 2 ? `20${m[3]}` : m[3]; return `${y}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`; }
  m = t.match(/^(\d{1,2})[ -]([A-Za-z]{3})[a-z]*[ -,]+(\d{4})/);
  if (m) { const mo = MONTH.indexOf(m[2].toLowerCase()); if (mo >= 0) return `${m[3]}-${String(mo + 1).padStart(2, "0")}-${m[1].padStart(2, "0")}`; }
  m = t.match(/^([A-Za-z]{3})[a-z]* (\d{1,2}),? (\d{4})/);
  if (m) { const mo = MONTH.indexOf(m[1].toLowerCase()); if (mo >= 0) return `${m[3]}-${String(mo + 1).padStart(2, "0")}-${m[2].padStart(2, "0")}`; }
  return null;
}
const num = (s: string) => {
  const c = (s ?? "").replace(/[$,\s]/g, "");
  if (!c) return NaN;
  const neg = /^\(.*\)$/.test(c) || c.startsWith("-");
  const v = parseFloat(c.replace(/[()\-+]/g, ""));
  return neg ? -v : v;
};
const find = (headers: string[], words: string[]) => headers.findIndex((h) => words.some((w) => h.toLowerCase().includes(w)));
const tidy = (s: string) => s.replace(/\s{2,}/g, " ").replace(/\b(POS|DEBIT|PURCHASE|ACH|CARD \d+)\b/gi, "").trim().slice(0, 80) || s.trim();

export function ImportView() {
  const { categories } = useAppData();
  const toast = useToast();
  const router = useRouter();
  const [rows, setRows] = useState<string[][]>([]);
  const [fileName, setFileName] = useState("");
  const [map, setMap] = useState<Mapping>({ date: -1, desc: -1, amount: -1, debit: -1, credit: -1 });
  const [negIsSpend, setNegIsSpend] = useState(true);
  const [cats, setCats] = useState<Record<string, string>>({});
  const [busy, start] = useTransition();
  const [error, setError] = useState("");
  const headers = rows[0] ?? [];

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    setError(""); setCats({});
    const parsed = parseCsv(await f.text());
    if (parsed.length < 2) return setError("That file looks empty.");
    const h = parsed[0];
    const m: Mapping = {
      date: find(h, ["date", "posted"]),
      desc: find(h, ["description", "payee", "merchant", "name", "memo", "details"]),
      amount: find(h, ["amount", "value"]),
      debit: find(h, ["debit", "withdrawal", "spent"]),
      credit: find(h, ["credit", "deposit"]),
    };
    if (m.amount >= 0 && (m.amount === m.debit || m.amount === m.credit)) m.amount = -1;
    setRows(parsed); setFileName(f.name); setMap(m);
    if (m.amount >= 0) {
      const vals = parsed.slice(1).map((r) => num(r[m.amount])).filter((v) => !isNaN(v));
      setNegIsSpend(vals.filter((v) => v < 0).length >= vals.length / 2);
    }
  }

  const items = useMemo(() => {
    if (map.date < 0 || map.desc < 0 || (map.amount < 0 && map.debit < 0)) return [];
    const seen = new Map<string, number>();
    return rows.slice(1).flatMap((r) => {
      const date = parseDate(r[map.date] ?? "");
      const merchant = tidy(r[map.desc] ?? "");
      let v: number;
      if (map.amount >= 0) v = num(r[map.amount]) * (negIsSpend ? 1 : -1);
      else v = !isNaN(num(r[map.debit])) && num(r[map.debit]) !== 0 ? -Math.abs(num(r[map.debit])) : Math.abs(num(r[map.credit] ?? ""));
      if (!date || !merchant || isNaN(v) || v === 0) return [];
      const base = `${date}|${Math.round(v * 100)}|${merchant.toLowerCase()}`;
      const n = (seen.get(base) ?? 0) + 1;
      seen.set(base, n);
      return [{ date, merchant, amount_cents: Math.round(Math.abs(v) * 100), kind: (v < 0 ? "expense" : "income") as "expense" | "income", hash: `${base}|${n}` }];
    });
  }, [rows, map, negIsSpend]);

  const spend = items.filter((i) => i.kind === "expense").reduce((a, i) => a + i.amount_cents, 0);

  const suggest = () => start(async () => {
    try { setCats(await suggestImportCategories(items.map((i) => i.merchant))); }
    catch { setError("Couldn't sort them automatically. You can still import."); }
  });

  const doImport = () => start(async () => {
    const res = await importTransactions(items.map((i) => ({ ...i, category_id: cats[i.merchant] ?? null })));
    toast(`Imported ${res.inserted}${res.skipped ? ` · ${res.skipped} already here` : ""}`);
    router.push("/activity");
  });

  const catOf = (id?: string) => categories.find((c) => c.id === id);
  const Pick = ({ label, k }: { label: string; k: keyof Mapping }) => (
    <div className="field">
      <label htmlFor={`m-${k}`}>{label}</label>
      <select id={`m-${k}`} value={map[k]} onChange={(e) => setMap({ ...map, [k]: Number(e.target.value) })}>
        <option value={-1}>—</option>
        {headers.map((h, i) => <option key={i} value={i}>{h || `Column ${i + 1}`}</option>)}
      </select>
    </div>
  );

  return (
    <Page title="Import" leading={<Link href="/activity" className="nav-btn"><ChevronLeft size={22} /> Activity</Link>}>
      <section className="section">
        <label className="card card-pad center stack gap-8" style={{ alignItems: "center", cursor: "pointer", padding: 28 }}>
          <Glyph icon="Receipt" color="indigo" size="xl" />
          <span className="t-headline">{fileName || "Choose a CSV File"}</span>
          <span className="t-subhead c-2">Download it from your bank or card website, usually under Statements or Activity, then Export.</span>
          <input type="file" accept=".csv,text/csv" onChange={onFile} className="sr-only" />
          <span className="btn small" style={{ marginTop: 6 }}><FileSpreadsheet size={16} aria-hidden /> {fileName ? "Choose Another" : "Choose File"}</span>
        </label>
      </section>

      {headers.length > 0 && (
        <>
          <section className="section">
            <div className="section-header"><span className="caps">Columns</span></div>
            <div className="list">
              <Pick label="Date" k="date" />
              <Pick label="Description" k="desc" />
              {map.debit < 0 || map.amount >= 0 ? <Pick label="Amount" k="amount" /> : <><Pick label="Money Out" k="debit" /><Pick label="Money In" k="credit" /></>}
              {map.amount >= 0 && (
                <div className="field">
                  <span className="grow">Negative means spending</span>
                  <span className="toggle"><input type="checkbox" checked={negIsSpend} onChange={(e) => setNegIsSpend(e.target.checked)} aria-label="Negative amounts are spending" /><span /></span>
                </div>
              )}
            </div>
            <p className="section-footer">We guessed these from the file. Change any that look wrong.</p>
          </section>

          {items.length > 0 ? (
            <>
              <section className="section">
                <div className="section-header">
                  <span className="caps">{items.length} transactions · {money(spend)} spent</span>
                  <button onClick={suggest} disabled={busy}><Sparkles size={15} aria-hidden style={{ display: "inline", verticalAlign: -2 }} /> Sort Automatically</button>
                </div>
                <ul className="list">
                  {items.slice(0, 40).map((i) => {
                    const c = catOf(cats[i.merchant]);
                    return (
                      <li key={i.hash}><div className="row with-icon">
                        <Glyph icon={c?.icon ?? "Ellipsis"} color={c?.color ?? "gray"} />
                        <div className="row-main"><div className="row-title">{i.merchant}</div><div className="row-sub">{i.date} · {c?.name ?? "Not sorted yet"}</div></div>
                        <span className="row-value strong" style={{ color: i.kind === "income" ? "var(--green-text)" : undefined }}>{i.kind === "income" ? "+" : ""}{money(i.amount_cents)}</span>
                      </div></li>
                    );
                  })}
                </ul>
                {items.length > 40 && <p className="section-footer">and {items.length - 40} more</p>}
              </section>
              <button className="btn" onClick={doImport} disabled={busy}>{busy ? "Working…" : `Import ${items.length} Transactions`}</button>
              <p className="t-footnote c-2 center">Duplicates are skipped automatically, so it&rsquo;s safe to import overlapping files.</p>
            </>
          ) : (
            <p className="empty">Pick the date, description and amount columns to see a preview.</p>
          )}
        </>
      )}
      {error && <p className="c-red center" role="alert">{error}</p>}
    </Page>
  );
}
