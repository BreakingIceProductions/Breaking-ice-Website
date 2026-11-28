import "server-only";
import { q, one, newId } from "./db";
import { isoDate } from "./format";

export interface Kid {
  id: string;
  name: string;
  emoji: string;
  color: string;
  allowance_cents: number;
  allowance_day: number;
  split_spend: number;
  split_save: number;
  split_give: number;
  allowance_paid_through: string | null;
}

export interface KidEntry {
  id: string;
  kid_id: string;
  kind: "allowance" | "chore" | "gift" | "spend" | "deposit" | "goal" | "adjust";
  title: string;
  emoji: string;
  spend_cents: number;
  save_cents: number;
  give_cents: number;
  status: "pending" | "approved" | "declined";
  created_at: string;
}

export interface Goal { id: string; name: string; emoji: string; target_cents: number; done_at: string | null }
export interface Chore { id: string; name: string; emoji: string; reward_cents: number }

export interface KidState extends Kid {
  jars: { spend: number; save: number; give: number };
  total: number;
  goals: Goal[];
  chores: Chore[];
  pending: KidEntry[];
  recent: KidEntry[];
  choresDoneToday: string[];
}

export const KID_FIELDS = `id, name, emoji, color, allowance_cents, allowance_day, split_spend, split_save, split_give, allowance_paid_through`;

/** Split an amount across the jars by the kid's percentages; rounding goes to Spend. */
export function split(kid: Pick<Kid, "split_spend" | "split_save" | "split_give">, cents: number) {
  const save = Math.round((cents * kid.split_save) / 100);
  const give = Math.round((cents * kid.split_give) / 100);
  return { spend: cents - save - give, save, give };
}

/** Credit any allowance paydays that have passed (at most 8 weeks back). Safe to call often. */
export async function accrueAllowance(kid: Kid, todayIso: string) {
  if (kid.allowance_cents <= 0) return;
  const paidThrough = kid.allowance_paid_through ?? todayIso;
  const [y, m, dd] = todayIso.split("-").map(Number);
  const d = new Date(y, m - 1, dd);
  const paydays: string[] = [];
  for (let i = 0; i < 8; i++) {
    const back = (d.getDay() - kid.allowance_day + 7) % 7;
    d.setDate(d.getDate() - back);
    const iso = isoDate(d);
    if (iso <= paidThrough) break;
    paydays.unshift(iso);
    d.setDate(d.getDate() - 1);
  }
  if (!paydays.length) return;
  const s = split(kid, kid.allowance_cents);
  for (const day of paydays) {
    await q(
      `INSERT INTO kid_entries (id, kid_id, kind, title, emoji, spend_cents, save_cents, give_cents, status, period, created_at)
       VALUES ($1,$2,'allowance','Allowance','🌟',$3,$4,$5,'approved',$6,$7::date + time '08:00')
       ON CONFLICT DO NOTHING`,
      [newId(), kid.id, s.spend, s.save, s.give, day, day],
    );
  }
  await q(`UPDATE kids SET allowance_paid_through = $2 WHERE id = $1`, [kid.id, paydays[paydays.length - 1]]);
}

export async function listKids(householdId: string, today: string): Promise<KidState[]> {
  const kids = await q<Kid>(`SELECT ${KID_FIELDS} FROM kids WHERE household_id = $1 ORDER BY sort, created_at`, [householdId]);
  return Promise.all(kids.map((k) => kidState(k, today)));
}

export async function getKid(householdId: string, kidId: string, today: string): Promise<KidState | null> {
  const kid = await one<Kid>(`SELECT ${KID_FIELDS} FROM kids WHERE household_id = $1 AND id = $2`, [householdId, kidId]);
  return kid ? kidState(kid, today) : null;
}

async function kidState(kid: Kid, today: string): Promise<KidState> {
  await accrueAllowance(kid, today);
  const [bal, goals, chores, pending, recent, doneWeek] = await Promise.all([
    one<{ spend: number; save: number; give: number }>(
      `SELECT coalesce(sum(spend_cents),0)::int AS spend, coalesce(sum(save_cents),0)::int AS save, coalesce(sum(give_cents),0)::int AS give
       FROM kid_entries WHERE kid_id = $1 AND status = 'approved'`,
      [kid.id],
    ),
    q<Goal>(`SELECT id, name, emoji, target_cents, done_at FROM kid_goals WHERE kid_id = $1 AND done_at IS NULL ORDER BY created_at`, [kid.id]),
    q<Chore>(`SELECT id, name, emoji, reward_cents FROM chores WHERE kid_id = $1 AND active ORDER BY created_at`, [kid.id]),
    q<KidEntry>(`SELECT * FROM kid_entries WHERE kid_id = $1 AND status = 'pending' ORDER BY created_at DESC`, [kid.id]),
    q<KidEntry>(`SELECT * FROM kid_entries WHERE kid_id = $1 AND status <> 'pending' ORDER BY created_at DESC LIMIT 25`, [kid.id]),
    q<{ chore_id: string }>(
      `SELECT DISTINCT chore_id FROM kid_entries WHERE kid_id = $1 AND kind = 'chore' AND status <> 'declined' AND created_at >= $2::date`,
      [kid.id, today],
    ),
  ]);
  const jars = bal ?? { spend: 0, save: 0, give: 0 };
  return {
    ...kid,
    jars,
    total: jars.spend + jars.save + jars.give,
    goals,
    chores,
    pending,
    recent,
    choresDoneToday: doneWeek.map((r) => r.chore_id),
  };
}
