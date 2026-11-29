"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { q, one, newId } from "./db";
import { authed } from "./session";
import { today } from "./today";
import { getCategories } from "./household";
import { averageByCategory } from "./data";
import { categorizeMerchants } from "./scan";
import { split, KID_FIELDS, type Kid } from "./kids";
import { reconcile, reconcileReceipt } from "./reconcile";

const refresh = () => revalidatePath("/", "layout");

/* ------------------------------ Transactions ---------------------------- */

const TxnInput = z.object({
  id: z.string().optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  merchant: z.string().trim().min(1).max(120),
  amount_cents: z.number().int().positive().max(10_000_000_00),
  kind: z.enum(["expense", "income"]),
  category_id: z.string().nullable(),
  notes: z.string().max(1000).default(""),
  tags: z.array(z.string().trim().toLowerCase().min(1).max(30)).max(12).default([]),
  source: z.enum(["manual", "scan", "csv"]).default("manual"),
  doc_type: z.string().nullable().default(null),
  receipt_id: z.string().nullable().default(null),
  line_items: z.array(z.object({ description: z.string(), amount: z.number() })).nullable().default(null),
  due_date: z.string().nullable().default(null),
  user_id: z.string().nullable().optional(),
});
export type TxnInputT = z.input<typeof TxnInput>;

export async function saveTransaction(input: TxnInputT) {
  const s = await authed();
  const t = TxnInput.parse(input);
  const tags = [...new Set(t.tags.map((x) => x.replace(/^#/, "")))];
  const userId = t.user_id === undefined ? s.userId : t.user_id;
  if (t.id) {
    const existing = await one(`SELECT id FROM transactions WHERE id = $1 AND household_id = $2`, [t.id, s.householdId]);
    if (existing) {
      await q(
        `UPDATE transactions SET date=$3, merchant=$4, amount_cents=$5, kind=$6, category_id=$7, notes=$8, tags=$9,
           due_date=$10, user_id=$11 WHERE id=$1 AND household_id=$2`,
        [t.id, s.householdId, t.date, t.merchant, t.amount_cents, t.kind, t.category_id, t.notes, tags, t.due_date, userId],
      );
      refresh();
      return { id: t.id };
    }
  }
  const id = t.id ?? newId();
  await q(
    `INSERT INTO transactions (id, household_id, user_id, date, merchant, amount_cents, kind, category_id, notes, tags, source, doc_type, receipt_id, line_items, due_date)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14::jsonb,$15)`,
    [id, s.householdId, userId, t.date, t.merchant, t.amount_cents, t.kind, t.category_id, t.notes, tags, t.source, t.doc_type,
      t.receipt_id, t.line_items ? JSON.stringify(t.line_items) : null, t.due_date],
  );
  refresh();
  return { id };
}

export async function deleteTransaction(id: string) {
  const s = await authed();
  await q(`DELETE FROM transactions WHERE id = $1 AND household_id = $2`, [id, s.householdId]);
  refresh();
}

/* -------------------------------- Budgets ------------------------------- */

export async function setBudget(categoryId: string, cents: number) {
  const s = await authed();
  await q(`UPDATE categories SET budget_cents = $3 WHERE id = $1 AND household_id = $2`, [categoryId, s.householdId, Math.max(0, Math.round(cents))]);
  refresh();
}

/** Set each category's budget to its recent 3-month average, rounded up to a friendly number. */
export async function suggestBudgets(month: string) {
  const s = await authed();
  const avgs = await averageByCategory(s.householdId, month);
  let n = 0;
  for (const a of avgs) {
    if (a.avg <= 0) continue;
    const step = a.avg > 50000 ? 5000 : a.avg > 10000 ? 2500 : 1000;
    await q(`UPDATE categories SET budget_cents = $3 WHERE id = $1 AND household_id = $2`, [a.category_id, s.householdId, Math.ceil(a.avg / step) * step]);
    n++;
  }
  refresh();
  return n;
}

/* ------------------------------- Categories ----------------------------- */

export async function saveCategory(input: { id?: string; name: string; icon: string; color: string; kind: "expense" | "income" }) {
  const s = await authed();
  const name = input.name.trim().slice(0, 40);
  if (!name) throw new Error("Give the category a name.");
  if (input.id) {
    await q(`UPDATE categories SET name=$3, icon=$4, color=$5 WHERE id=$1 AND household_id=$2`, [input.id, s.householdId, name, input.icon, input.color]);
  } else {
    const max = await one<{ m: number }>(`SELECT coalesce(max(sort),0)::int AS m FROM categories WHERE household_id = $1`, [s.householdId]);
    await q(`INSERT INTO categories (id, household_id, name, icon, color, kind, sort) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [newId(), s.householdId, name, input.icon, input.color, input.kind, (max?.m ?? 0) + 1]);
  }
  refresh();
}

export async function archiveCategory(id: string) {
  const s = await authed();
  await q(`UPDATE categories SET archived = true WHERE id = $1 AND household_id = $2`, [id, s.householdId]);
  refresh();
}

/* ------------------------------ Family members -------------------------- */

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const makeCode = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => CODE_CHARS[b % CODE_CHARS.length]).join("");

/** Invite a new adult (by name) or let an existing member add a device (by userId). Valid 7 days. */
export async function createInvite(opts: { name?: string; userId?: string }) {
  const s = await authed();
  if (opts.userId) {
    const u = await one(`SELECT id FROM users WHERE id = $1 AND household_id = $2`, [opts.userId, s.householdId]);
    if (!u) throw new Error("That person isn't in this family.");
  }
  const code = makeCode();
  await q(`INSERT INTO invites (code, household_id, user_id, name, expires_at) VALUES ($1,$2,$3,$4, now() + interval '7 days')`, [
    code, s.householdId, opts.userId ?? null, opts.name?.trim().slice(0, 40) || null,
  ]);
  return code;
}

export async function removeMember(userId: string) {
  const s = await authed();
  if (userId === s.userId) throw new Error("You can't remove yourself.");
  await q(`DELETE FROM users WHERE id = $1 AND household_id = $2`, [userId, s.householdId]);
  refresh();
}

export async function renameHousehold(name: string) {
  const s = await authed();
  const n = name.trim().slice(0, 60);
  if (n) await q(`UPDATE households SET name = $2 WHERE id = $1`, [s.householdId, n]);
  refresh();
}

export async function renameMember(name: string) {
  const s = await authed();
  const n = name.trim().slice(0, 40);
  if (n) await q(`UPDATE users SET name = $2 WHERE id = $1`, [s.userId, n]);
  refresh();
}

/* ---------------------------------- Kids -------------------------------- */

async function ownKid(householdId: string, kidId: string) {
  const kid = await one<Kid>(`SELECT ${KID_FIELDS} FROM kids WHERE id = $1 AND household_id = $2`, [kidId, householdId]);
  if (!kid) throw new Error("Couldn't find that child.");
  return kid;
}

const KidInput = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(1).max(30),
  emoji: z.string().min(1).max(8),
  color: z.string(),
  allowance_cents: z.number().int().min(0).max(100000),
  allowance_day: z.number().int().min(0).max(6),
  split_spend: z.number().int().min(0).max(100),
  split_save: z.number().int().min(0).max(100),
  split_give: z.number().int().min(0).max(100),
});

export async function saveKid(input: z.input<typeof KidInput>) {
  const s = await authed();
  const k = KidInput.parse(input);
  if (k.split_spend + k.split_save + k.split_give !== 100) throw new Error("The three jars need to add up to 100%.");
  if (k.id) {
    const before = await ownKid(s.householdId, k.id);
    // Starting (or restarting) an allowance begins from today, with no back pay.
    const restart = before.allowance_cents === 0 && k.allowance_cents > 0;
    await q(
      `UPDATE kids SET name=$3, emoji=$4, color=$5, allowance_cents=$6, allowance_day=$7, split_spend=$8, split_save=$9, split_give=$10
         ${restart ? ", allowance_paid_through = $11" : ""}
       WHERE id=$1 AND household_id=$2`,
      [k.id, s.householdId, k.name, k.emoji, k.color, k.allowance_cents, k.allowance_day, k.split_spend, k.split_save, k.split_give, ...(restart ? [await today()] : [])],
    );
    refresh();
    return k.id;
  }
  const id = newId();
  await q(
    `INSERT INTO kids (id, household_id, name, emoji, color, allowance_cents, allowance_day, split_spend, split_save, split_give, allowance_paid_through)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
    [id, s.householdId, k.name, k.emoji, k.color, k.allowance_cents, k.allowance_day, k.split_spend, k.split_save, k.split_give, await today()],
  );
  refresh();
  return id;
}

export async function deleteKid(kidId: string) {
  const s = await authed();
  await q(`DELETE FROM kids WHERE id = $1 AND household_id = $2`, [kidId, s.householdId]);
  refresh();
}

export async function saveGoal(kidId: string, goal: { name: string; emoji: string; target_cents: number }) {
  const s = await authed();
  await ownKid(s.householdId, kidId);
  if (!goal.name.trim() || goal.target_cents <= 0) throw new Error("Give the goal a name and a price.");
  await q(`INSERT INTO kid_goals (id, kid_id, name, emoji, target_cents) VALUES ($1,$2,$3,$4,$5)`, [
    newId(), kidId, goal.name.trim().slice(0, 40), goal.emoji, Math.round(goal.target_cents),
  ]);
  refresh();
}

export async function deleteGoal(kidId: string, goalId: string) {
  const s = await authed();
  await ownKid(s.householdId, kidId);
  await q(`DELETE FROM kid_goals WHERE id = $1 AND kid_id = $2`, [goalId, kidId]);
  refresh();
}

/** The goal is reached: take the price out of the Save jar and celebrate. */
export async function completeGoal(kidId: string, goalId: string) {
  const s = await authed();
  await ownKid(s.householdId, kidId);
  const g = await one<{ name: string; emoji: string; target_cents: number }>(
    `UPDATE kid_goals SET done_at = now() WHERE id = $1 AND kid_id = $2 AND done_at IS NULL RETURNING name, emoji, target_cents`,
    [goalId, kidId],
  );
  if (!g) return;
  await q(`INSERT INTO kid_entries (id, kid_id, kind, title, emoji, save_cents, status, goal_id, decided_at) VALUES ($1,$2,'goal',$3,$4,$5,'approved',$6, now())`, [
    newId(), kidId, `Bought ${g.name}`, g.emoji, -g.target_cents, goalId,
  ]);
  refresh();
}

export async function saveChore(kidId: string, chore: { name: string; emoji: string; reward_cents: number }) {
  const s = await authed();
  await ownKid(s.householdId, kidId);
  if (!chore.name.trim()) throw new Error("Give the chore a name.");
  await q(`INSERT INTO chores (id, kid_id, name, emoji, reward_cents) VALUES ($1,$2,$3,$4,$5)`, [
    newId(), kidId, chore.name.trim().slice(0, 40), chore.emoji, Math.max(0, Math.round(chore.reward_cents)),
  ]);
  refresh();
}

export async function deleteChore(kidId: string, choreId: string) {
  const s = await authed();
  await ownKid(s.householdId, kidId);
  await q(`UPDATE chores SET active = false WHERE id = $1 AND kid_id = $2`, [choreId, kidId]);
  refresh();
}

/** Child taps "I did it!" — waits for a grown-up to approve. */
export async function kidDidChore(kidId: string, choreId: string) {
  const s = await authed();
  const kid = await ownKid(s.householdId, kidId);
  const chore = await one<{ name: string; emoji: string; reward_cents: number }>(
    `SELECT name, emoji, reward_cents FROM chores WHERE id = $1 AND kid_id = $2 AND active`,
    [choreId, kidId],
  );
  if (!chore) throw new Error("That chore is gone.");
  const sp = split(kid, chore.reward_cents);
  await q(
    `INSERT INTO kid_entries (id, kid_id, kind, title, emoji, spend_cents, save_cents, give_cents, status, chore_id) VALUES ($1,$2,'chore',$3,$4,$5,$6,$7,'pending',$8)`,
    [newId(), kidId, chore.name, chore.emoji, sp.spend, sp.save, sp.give, choreId],
  );
  refresh();
}

/** Money in (gift, found, tooth fairy…) or out (spent / gave). Kids' requests wait for approval. */
export async function kidMoney(kidId: string, opts: { direction: "in" | "out"; cents: number; title: string; emoji: string; jar?: "spend" | "save" | "give"; byParent?: boolean }) {
  const s = await authed();
  const kid = await ownKid(s.householdId, kidId);
  const cents = Math.round(opts.cents);
  if (!(cents > 0)) throw new Error("Pick an amount first.");
  let parts = { spend: 0, save: 0, give: 0 };
  if (opts.direction === "in") parts = opts.jar ? { ...parts, [opts.jar]: cents } : split(kid, cents);
  else parts = { ...parts, [opts.jar ?? "spend"]: -cents };
  await q(
    `INSERT INTO kid_entries (id, kid_id, kind, title, emoji, spend_cents, save_cents, give_cents, status, decided_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [newId(), kidId, opts.direction === "in" ? "gift" : "spend", opts.title.slice(0, 40), opts.emoji, parts.spend, parts.save, parts.give,
      opts.byParent ? "approved" : "pending", opts.byParent ? new Date().toISOString() : null],
  );
  refresh();
}

/** Set each jar to an exact amount (e.g. savings from before the app). Records the difference, no split. */
export async function setKidJars(kidId: string, target: { spend: number; save: number; give: number }) {
  const s = await authed();
  await ownKid(s.householdId, kidId);
  for (const v of Object.values(target)) if (!Number.isFinite(v) || v < 0 || v > 10_000_000) throw new Error("Amounts must be $0 or more.");
  const cur = await one<{ spend: number; save: number; give: number; n: number }>(
    `SELECT coalesce(sum(spend_cents),0)::int AS spend, coalesce(sum(save_cents),0)::int AS save, coalesce(sum(give_cents),0)::int AS give,
            count(*)::int AS n FROM kid_entries WHERE kid_id = $1 AND status = 'approved'`,
    [kidId],
  );
  const d = {
    spend: Math.round(target.spend) - (cur?.spend ?? 0),
    save: Math.round(target.save) - (cur?.save ?? 0),
    give: Math.round(target.give) - (cur?.give ?? 0),
  };
  if (!d.spend && !d.save && !d.give) return;
  const first = (cur?.n ?? 0) === 0;
  await q(
    `INSERT INTO kid_entries (id, kid_id, kind, title, emoji, spend_cents, save_cents, give_cents, status, decided_at)
     VALUES ($1,$2,'adjust',$3,$4,$5,$6,$7,'approved', now())`,
    [newId(), kidId, first ? "Money I already had" : "Jars updated by a grown-up", first ? "🐷" : "✏️", d.spend, d.save, d.give],
  );
  refresh();
}

export async function decideKidEntry(entryId: string, approve: boolean) {
  const s = await authed();
  await q(
    `UPDATE kid_entries SET status = $3, decided_at = now()
     WHERE id = $1 AND status = 'pending' AND kid_id IN (SELECT id FROM kids WHERE household_id = $2)`,
    [entryId, s.householdId, approve ? "approved" : "declined"],
  );
  refresh();
}

/* ------------------------------- CSV import ----------------------------- */

const ImportRow = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  merchant: z.string().trim().min(1).max(120),
  amount_cents: z.number().int().positive(),
  kind: z.enum(["expense", "income"]),
  category_id: z.string().nullable(),
  hash: z.string(),
  /** Existing transaction (a scanned receipt or hand entry) this bank row is the same purchase as. */
  link_id: z.string().nullable().optional(),
});

type Existing = { id: string; date: string; merchant: string; amount_cents: number; kind: "expense" | "income" };

/** Which bank rows are purchases already in the app? Matches receipts/hand entries not yet linked to a bank row. */
export async function findImportMatches(rows: { date: string; merchant: string; amount_cents: number; kind: "expense" | "income" }[]) {
  const s = await authed();
  if (!rows.length) return [];
  const dates = rows.map((r) => r.date).sort();
  const existing = await q<Existing>(
    `SELECT id, date, merchant, amount_cents, kind FROM transactions
     WHERE household_id = $1 AND source <> 'csv' AND import_hash IS NULL
       AND date BETWEEN to_char($2::date - 6, 'YYYY-MM-DD') AND to_char($3::date + 2, 'YYYY-MM-DD')`,
    [s.householdId, dates[0], dates[dates.length - 1]],
  );
  const byId = new Map(existing.map((e) => [e.id, e]));
  return reconcile(rows, existing).map((m) => {
    const e = byId.get(m.existingId)!;
    return { index: m.index, existingId: e.id, merchant: e.merchant, date: e.date, amount_cents: e.amount_cents, exact: m.exact };
  });
}

export async function importTransactions(rows: z.input<typeof ImportRow>[]) {
  const s = await authed();
  const parsed = z.array(ImportRow).max(5000).parse(rows);
  const fresh = parsed.filter((r) => !r.link_id);
  const links = parsed.filter((r) => r.link_id);
  let inserted = 0;
  for (let i = 0; i < fresh.length; i += 500) {
    const chunk = fresh.slice(i, i + 500);
    const res = await q(
      `INSERT INTO transactions (id, household_id, user_id, date, merchant, amount_cents, kind, category_id, source, import_hash, tags)
       SELECT id, $1, $2, date, merchant, amount, kind, cat, 'csv', hash, '{imported}'
       FROM unnest($3::text[], $4::text[], $5::text[], $6::int[], $7::text[], $8::text[], $9::text[])
            AS x(id, date, merchant, amount, kind, cat, hash)
       ON CONFLICT DO NOTHING RETURNING id`,
      [
        s.householdId, s.userId,
        chunk.map(() => newId()), chunk.map((r) => r.date), chunk.map((r) => r.merchant), chunk.map((r) => r.amount_cents),
        chunk.map((r) => r.kind), chunk.map((r) => r.category_id), chunk.map((r) => r.hash),
      ],
    );
    inserted += res.length;
  }
  // Same purchase already in the app: keep the receipt's details, take the bank's final amount
  // (tips get added after the receipt prints), and remember the bank row so re-imports skip it.
  let linked = 0;
  for (const r of links) {
    const res = await q(
      `UPDATE transactions SET import_hash = $3,
         notes = CASE WHEN amount_cents <> $4 THEN trim(both E'\n' from notes || E'\n' || 'Bank charged ' || to_char($4 / 100.0, 'FM$999,999,990.00') || ' (receipt said ' || to_char(amount_cents / 100.0, 'FM$999,999,990.00') || ')') ELSE notes END,
         amount_cents = $4
       WHERE id = $1 AND household_id = $2 AND import_hash IS NULL
         AND NOT EXISTS (SELECT 1 FROM transactions t2 WHERE t2.household_id = $2 AND t2.import_hash = $3)
       RETURNING id`,
      [r.link_id, s.householdId, r.hash, r.amount_cents],
    );
    linked += res.length;
  }
  refresh();
  return { inserted, linked, skipped: parsed.length - inserted - linked };
}

/** After scanning a receipt: is this purchase already here from a bank import? */
export async function findBankMatch(receipt: { date: string; merchant: string; amount_cents: number; kind: "expense" | "income" }) {
  const s = await authed();
  const rows = await q<Existing>(
    `SELECT id, date, merchant, amount_cents, kind FROM transactions
     WHERE household_id = $1 AND source = 'csv' AND receipt_id IS NULL
       AND date BETWEEN to_char($2::date - 2, 'YYYY-MM-DD') AND to_char($2::date + 6, 'YYYY-MM-DD')`,
    [s.householdId, receipt.date],
  );
  const id = reconcileReceipt(receipt, rows);
  return rows.find((r) => r.id === id) ?? null;
}

/** Merge a scanned receipt into the bank row for the same purchase (bank amount wins). */
export async function attachReceipt(existingId: string, input: TxnInputT) {
  const s = await authed();
  const t = TxnInput.parse(input);
  const res = await q(
    `UPDATE transactions SET merchant = $3, date = $4, category_id = coalesce($5, category_id),
       tags = (SELECT array(SELECT DISTINCT unnest(array_remove(tags, 'imported') || $6::text[]))),
       notes = $7, receipt_id = $8, line_items = $9::jsonb, doc_type = $10, due_date = $11, user_id = $12
     WHERE id = $1 AND household_id = $2 RETURNING id`,
    [existingId, s.householdId, t.merchant, t.date, t.category_id, t.tags, t.notes, t.receipt_id,
      t.line_items ? JSON.stringify(t.line_items) : null, t.doc_type, t.due_date, s.userId],
  );
  if (!res.length) throw new Error("That bank charge is gone. Save as new instead.");
  refresh();
  return { id: existingId };
}

/** Best-guess categories for imported rows: the family's history first, then Claude for the rest. */
export async function suggestImportCategories(merchants: string[]) {
  const s = await authed();
  const unique = [...new Set(merchants.map((m) => m.trim()).filter(Boolean))].slice(0, 400);
  const out: Record<string, string> = {};
  if (!unique.length) return out;
  const known = await q<{ m: string; category_id: string }>(
    `SELECT DISTINCT ON (lower(merchant)) lower(merchant) AS m, category_id FROM transactions
     WHERE household_id = $1 AND category_id IS NOT NULL AND lower(merchant) = ANY($2) ORDER BY lower(merchant), created_at DESC`,
    [s.householdId, unique.map((m) => m.toLowerCase())],
  );
  const knownMap = new Map(known.map((k) => [k.m, k.category_id]));
  const rest: string[] = [];
  for (const m of unique) {
    const hit = knownMap.get(m.toLowerCase());
    if (hit) out[m] = hit;
    else rest.push(m);
  }
  if (rest.length) {
    try {
      Object.assign(out, await categorizeMerchants(rest, await getCategories(s.householdId)));
    } catch (e) {
      console.error("categorize failed", e);
    }
  }
  return out;
}
