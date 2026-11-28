import "server-only";
import { q, one } from "./db";
import { MONTHS, daysInMonth, shiftMonth } from "./format";

export interface Txn {
  id: string;
  date: string;
  merchant: string;
  amount_cents: number;
  kind: "expense" | "income";
  category_id: string | null;
  category_name: string | null;
  category_icon: string | null;
  category_color: string | null;
  notes: string;
  tags: string[];
  source: string;
  doc_type: string | null;
  receipt_id: string | null;
  line_items: { description: string; amount: number }[] | null;
  due_date: string | null;
  user_id: string | null;
  user_name: string | null;
}

const TXN_SELECT = `
  SELECT t.id, t.date, t.merchant, t.amount_cents, t.kind, t.category_id, c.name AS category_name, c.icon AS category_icon,
         c.color AS category_color, t.notes, t.tags, t.source, t.doc_type, t.receipt_id, t.line_items, t.due_date,
         t.user_id, u.name AS user_name
  FROM transactions t
  LEFT JOIN categories c ON c.id = t.category_id
  LEFT JOIN users u ON u.id = t.user_id`;

export interface TxnFilter {
  search?: string;
  categoryId?: string;
  userId?: string;
  docType?: string;
  month?: string;
  limit?: number;
}

/**
 * Natural search: every word must match something — merchant, notes, tags, category,
 * person, an amount ("42.10", "$42"), a month name ("march"), or a year ("2025").
 */
export async function listTransactions(householdId: string, f: TxnFilter = {}): Promise<Txn[]> {
  const where: string[] = ["t.household_id = $1"];
  const params: unknown[] = [householdId];
  const p = (v: unknown) => {
    params.push(v);
    return `$${params.length}`;
  };

  for (const raw of (f.search || "").toLowerCase().split(/\s+/).filter(Boolean).slice(0, 6)) {
    const term = raw.replace(/^#/, "");
    const ors: string[] = [];
    const like = p(`%${term}%`);
    ors.push(`t.merchant ILIKE ${like}`, `t.notes ILIKE ${like}`, `array_to_string(t.tags, ' ') ILIKE ${like}`,
      `c.name ILIKE ${like}`, `u.name ILIKE ${like}`, `coalesce(t.doc_type,'') ILIKE ${like}`);
    const amount = term.replace(/[$,]/g, "");
    if (/^\d+(\.\d{1,2})?$/.test(amount)) {
      const cents = Math.round(parseFloat(amount) * 100);
      if (amount.includes(".")) ors.push(`t.amount_cents = ${p(cents)}`);
      else ors.push(`(t.amount_cents >= ${p(cents)} AND t.amount_cents < ${p(cents + 100)})`);
    }
    const mi = MONTHS.findIndex((m) => m.toLowerCase().startsWith(term) && term.length >= 3);
    if (mi >= 0) ors.push(`substr(t.date, 6, 2) = ${p(String(mi + 1).padStart(2, "0"))}`);
    if (/^(19|20)\d\d$/.test(term)) ors.push(`substr(t.date, 1, 4) = ${p(term)}`);
    where.push(`(${ors.join(" OR ")})`);
  }
  if (f.categoryId) where.push(`t.category_id = ${p(f.categoryId)}`);
  if (f.userId) where.push(`t.user_id = ${p(f.userId)}`);
  if (f.docType) where.push(`t.doc_type = ${p(f.docType)}`);
  if (f.month) where.push(`substr(t.date, 1, 7) = ${p(f.month)}`);

  return q<Txn>(`${TXN_SELECT} WHERE ${where.join(" AND ")} ORDER BY t.date DESC, t.created_at DESC LIMIT ${Math.min(f.limit ?? 400, 2000)}`, params);
}

export async function getTransaction(householdId: string, id: string) {
  return one<Txn>(`${TXN_SELECT} WHERE t.household_id = $1 AND t.id = $2`, [householdId, id]);
}

export async function allTags(householdId: string) {
  const rows = await q<{ tag: string; n: number }>(
    `SELECT tag, count(*)::int AS n FROM transactions, unnest(tags) AS tag WHERE household_id = $1 GROUP BY tag ORDER BY n DESC LIMIT 30`,
    [householdId],
  );
  return rows.map((r) => r.tag);
}

/** Most recent category used for a merchant, so the family's own corrections win. */
export async function learnedCategory(householdId: string, merchant: string) {
  const row = await one<{ category_id: string }>(
    `SELECT category_id FROM transactions WHERE household_id = $1 AND lower(merchant) = lower($2) AND category_id IS NOT NULL
     ORDER BY created_at DESC LIMIT 1`,
    [householdId, merchant.trim()],
  );
  return row?.category_id ?? null;
}

export interface CategorySpend {
  id: string;
  name: string;
  icon: string;
  color: string;
  budget_cents: number;
  spent: number;
  count: number;
}

export interface Overview {
  month: string;
  spent: number;
  income: number;
  prevSpent: number;
  prevSpentToDate: number;
  byCategory: CategorySpend[];
  daily: number[]; // this month, index = day-1
  prevDaily: number[];
  byPerson: { name: string; color: string; spent: number }[];
  topMerchants: { merchant: string; spent: number; count: number }[];
  months: { month: string; spent: number; income: number }[]; // 12 months ending at `month`
  weekday: number[]; // average daily spend by weekday (Sun..Sat) over the 12 weeks before month end
  budgetTotal: number;
  txCount: number;
  dayOfMonth: number; // how far through the month we are (full month for past months)
}

export async function getOverview(householdId: string, month: string, today: string): Promise<Overview> {
  const prev = shiftMonth(month, -1);
  const first12 = shiftMonth(month, -11);
  const days = daysInMonth(month);
  const isCurrent = today.startsWith(month);
  const dayOfMonth = isCurrent ? Number(today.slice(8, 10)) : today < month ? 0 : days;
  const monthEnd = `${month}-${String(days).padStart(2, "0")}`;

  const [cats, daily, prevDaily, people, merchants, months, weekday, counts] = await Promise.all([
    q<CategorySpend>(
      `SELECT c.id, c.name, c.icon, c.color, c.budget_cents,
              coalesce(sum(t.amount_cents) FILTER (WHERE t.id IS NOT NULL), 0)::int AS spent, count(t.id)::int AS count
       FROM categories c
       LEFT JOIN transactions t ON t.category_id = c.id AND substr(t.date,1,7) = $2 AND t.kind = 'expense'
       WHERE c.household_id = $1 AND c.kind = 'expense' AND NOT c.archived
       GROUP BY c.id ORDER BY spent DESC, c.sort`,
      [householdId, month],
    ),
    q<{ d: number; s: number }>(
      `SELECT substr(date,9,2)::int AS d, sum(amount_cents)::int AS s FROM transactions
       WHERE household_id = $1 AND kind = 'expense' AND substr(date,1,7) = $2 GROUP BY 1`,
      [householdId, month],
    ),
    q<{ d: number; s: number }>(
      `SELECT substr(date,9,2)::int AS d, sum(amount_cents)::int AS s FROM transactions
       WHERE household_id = $1 AND kind = 'expense' AND substr(date,1,7) = $2 GROUP BY 1`,
      [householdId, prev],
    ),
    q<{ name: string; color: string; spent: number }>(
      `SELECT coalesce(u.name, 'Unassigned') AS name, coalesce(u.color, 'gray') AS color, sum(t.amount_cents)::int AS spent
       FROM transactions t LEFT JOIN users u ON u.id = t.user_id
       WHERE t.household_id = $1 AND t.kind = 'expense' AND substr(t.date,1,7) = $2 GROUP BY 1, 2 ORDER BY spent DESC`,
      [householdId, month],
    ),
    q<{ merchant: string; spent: number; count: number }>(
      `SELECT min(merchant) AS merchant, sum(amount_cents)::int AS spent, count(*)::int AS count FROM transactions
       WHERE household_id = $1 AND kind = 'expense' AND substr(date,1,7) = $2
       GROUP BY lower(merchant) ORDER BY spent DESC LIMIT 5`,
      [householdId, month],
    ),
    q<{ m: string; spent: number; income: number }>(
      `SELECT substr(date,1,7) AS m,
              coalesce(sum(amount_cents) FILTER (WHERE kind='expense'),0)::int AS spent,
              coalesce(sum(amount_cents) FILTER (WHERE kind='income'),0)::int AS income
       FROM transactions WHERE household_id = $1 AND substr(date,1,7) BETWEEN $2 AND $3 GROUP BY 1`,
      [householdId, first12, month],
    ),
    q<{ dow: number; s: number }>(
      `SELECT extract(dow FROM date::date)::int AS dow, sum(amount_cents)::int AS s FROM transactions
       WHERE household_id = $1 AND kind = 'expense' AND date::date > ($2::date - 84) AND date::date <= $2::date GROUP BY 1`,
      [householdId, isCurrent ? today : monthEnd],
    ),
    one<{ n: number; income: number }>(
      `SELECT count(*)::int AS n, coalesce(sum(amount_cents) FILTER (WHERE kind='income'),0)::int AS income
       FROM transactions WHERE household_id = $1 AND substr(date,1,7) = $2`,
      [householdId, month],
    ),
  ]);

  const dailyArr = Array(days).fill(0);
  for (const r of daily) dailyArr[r.d - 1] = r.s;
  const prevDays = daysInMonth(prev);
  const prevArr = Array(prevDays).fill(0);
  for (const r of prevDaily) prevArr[r.d - 1] = r.s;

  const monthMap = new Map(months.map((r) => [r.m, r]));
  const series = Array.from({ length: 12 }, (_, i) => {
    const m = shiftMonth(first12, i);
    const r = monthMap.get(m);
    return { month: m, spent: r?.spent ?? 0, income: r?.income ?? 0 };
  });

  const wd = Array(7).fill(0);
  for (const r of weekday) wd[r.dow] = Math.round(r.s / 12);

  const spent = dailyArr.reduce((a, b) => a + b, 0);
  const prevSpent = prevArr.reduce((a, b) => a + b, 0);
  const prevSpentToDate = prevArr.slice(0, Math.max(dayOfMonth, 0)).reduce((a, b) => a + b, 0);

  return {
    month,
    spent,
    income: counts?.income ?? 0,
    prevSpent,
    prevSpentToDate,
    byCategory: cats,
    daily: dailyArr,
    prevDaily: prevArr,
    byPerson: people,
    topMerchants: merchants,
    months: series,
    weekday: wd,
    budgetTotal: cats.reduce((a, c) => a + c.budget_cents, 0),
    txCount: counts?.n ?? 0,
    dayOfMonth,
  };
}

/** Average monthly spend per category over the 3 full months before `month`. */
export async function averageByCategory(householdId: string, month: string) {
  const from = shiftMonth(month, -3);
  const to = shiftMonth(month, -1);
  return q<{ category_id: string; avg: number }>(
    `SELECT category_id, (sum(amount_cents) / 3)::int AS avg FROM transactions
     WHERE household_id = $1 AND kind = 'expense' AND category_id IS NOT NULL AND substr(date,1,7) BETWEEN $2 AND $3
     GROUP BY category_id`,
    [householdId, from, to],
  );
}

export async function upcomingBills(householdId: string, today: string) {
  return q<Txn>(
    `${TXN_SELECT} WHERE t.household_id = $1 AND t.due_date IS NOT NULL AND t.due_date >= $2 ORDER BY t.due_date LIMIT 5`,
    [householdId, today],
  );
}
