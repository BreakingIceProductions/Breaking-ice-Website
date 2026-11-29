/**
 * Reconciling bank rows with receipts the family already scanned or typed in.
 *
 * A bank charge usually posts 0–5 days after the purchase, often with a messier
 * name ("TRADER JOE'S #552 SAN JOSE CA") and, at restaurants, with the tip added
 * after the receipt was printed. Pure functions here so the rules are testable.
 */

export interface MatchSide {
  id?: string;
  date: string; // YYYY-MM-DD
  merchant: string;
  amount_cents: number;
  kind: "expense" | "income";
}

export interface Match {
  /** Index into the "incoming" list (bank rows, or the one scanned receipt). */
  index: number;
  /** The existing transaction it matches. */
  existingId: string;
  /** Same amount to the cent, rather than a tip-adjusted near match. */
  exact: boolean;
}

const STOP = new Set(["the", "and", "inc", "llc", "corp", "co", "store", "pos", "debit", "purchase", "card", "payment", "online", "www", "com", "usa"]);

function tokens(s: string) {
  return new Set(
    s.toLowerCase()
      .replace(/['’]/g, "")
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length >= 3 && !STOP.has(t) && !/^\d+$/.test(t)),
  );
}

/** Do two merchant names plausibly refer to the same business? */
export function sameMerchant(a: string, b: string) {
  const ta = tokens(a), tb = tokens(b);
  for (const t of ta) {
    if (tb.has(t)) return true;
    for (const u of tb) if (t.length >= 4 && u.length >= 4 && (t.startsWith(u) || u.startsWith(t))) return true;
  }
  const squash = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");
  const sa = squash(a), sb = squash(b);
  return sa.length >= 5 && sb.length >= 5 && (sa.includes(sb.slice(0, 6)) || sb.includes(sa.slice(0, 6)));
}

const days = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86400000);

/**
 * Score how likely `bank` is the same purchase as `receipt` (0 = not a match).
 * - Same amount within the posting window → strong match (name helps but isn't required).
 * - Bank amount up to 35% higher with a matching name → tip added after the receipt.
 */
export function score(bank: MatchSide, receipt: MatchSide) {
  if (bank.kind !== receipt.kind) return 0;
  const lag = days(receipt.date, bank.date); // bank posts on or after the purchase
  if (lag < -1 || lag > 5) return 0;
  const named = sameMerchant(bank.merchant, receipt.merchant);
  if (bank.amount_cents === receipt.amount_cents) return 100 - Math.abs(lag) * 4 + (named ? 15 : 0);
  if (named && receipt.kind === "expense" && bank.amount_cents > receipt.amount_cents && bank.amount_cents <= receipt.amount_cents * 1.35) {
    return 60 - Math.abs(lag) * 4;
  }
  return 0;
}

/** Pair incoming rows with existing transactions, best matches first, each used at most once. */
export function reconcile(incoming: MatchSide[], existing: (MatchSide & { id: string })[]): Match[] {
  const pairs: { i: number; e: number; s: number }[] = [];
  incoming.forEach((row, i) => existing.forEach((ex, e) => {
    const s = score(row, ex);
    if (s > 0) pairs.push({ i, e, s });
  }));
  pairs.sort((a, b) => b.s - a.s);
  const usedI = new Set<number>(), usedE = new Set<number>();
  const out: Match[] = [];
  for (const p of pairs) {
    if (usedI.has(p.i) || usedE.has(p.e)) continue;
    usedI.add(p.i); usedE.add(p.e);
    out.push({ index: p.i, existingId: existing[p.e].id, exact: incoming[p.i].amount_cents === existing[p.e].amount_cents });
  }
  return out.sort((a, b) => a.index - b.index);
}

/** Bank-side scoring for a receipt scanned after the bank import (receipt is "incoming"). */
export function reconcileReceipt(receipt: MatchSide, bankRows: (MatchSide & { id: string })[]) {
  let best: { id: string; s: number } | null = null;
  for (const b of bankRows) {
    const s = score(b, receipt);
    if (s > 0 && (!best || s > best.s)) best = { id: b.id, s };
  }
  return best?.id ?? null;
}
