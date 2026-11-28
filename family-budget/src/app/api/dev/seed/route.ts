import { NextResponse } from "next/server";
import { q, newId } from "@/lib/db";
import { createHousehold } from "@/lib/household";
import { createSession } from "@/lib/session";
import { isoDate } from "@/lib/format";

/**
 * Local development only: wipes the local database, fills it with a year of
 * realistic sample data, and signs in as the first adult. Never runs in production.
 */
export async function GET(req: Request) {
  if (process.env.NODE_ENV === "production" || process.env.VERCEL || process.env.DATABASE_URL) {
    return new NextResponse("Not found", { status: 404 });
  }
  const url = new URL(req.url);
  if (url.searchParams.get("login")) {
    const u = await q<{ id: string; household_id: string }>(`SELECT id, household_id FROM users ORDER BY created_at LIMIT 1`);
    if (u[0]) await createSession(u[0].id, u[0].household_id);
    return NextResponse.redirect(new URL("/", req.url));
  }
  await q(`DELETE FROM households`);
  if (url.searchParams.get("empty")) return NextResponse.json({ ok: true, empty: true });
  const hid = await createHousehold("The Parkers");
  const a = newId(), b = newId();
  await q(`INSERT INTO users (id, household_id, name, color) VALUES ($1,$2,'Alex','blue'), ($3,$2,'Sam','pink')`, [a, hid, b]);
  const cat = (key: string) => `${hid.slice(0, 8)}-${key}`;

  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const pick = <T,>(arr: T[]) => arr[Math.floor(rand() * arr.length)];
  const rows: unknown[][] = [];
  const add = (date: Date, merchant: string, cents: number, key: string, tags: string[] = [], kind = "expense", user = rand() < 0.55 ? a : b, extra: { doc?: string; due?: string } = {}) => {
    if (isoDate(date) > isoDate()) return;
    rows.push([newId(), hid, user, isoDate(date), merchant, Math.round(cents), kind, cat(key), tags, extra.doc ?? null, extra.due ?? null]);
  };

  const now = new Date();
  for (let mo = 11; mo >= 0; mo--) {
    const y = now.getFullYear(), m = now.getMonth() - mo;
    const d = (day: number) => new Date(y, m, day);
    const season = 1 + 0.25 * Math.cos(((now.getMonth() - mo) / 12) * 2 * Math.PI);
    add(d(1), "Maple Street Apartments", 245000, "housing", ["rent", "auto-pay"], "expense", a);
    add(d(1), "Brightline Payroll", 412000, "paycheck", ["salary"], "income", a);
    add(d(15), "Brightline Payroll", 412000, "paycheck", ["salary"], "income", a);
    add(d(5), "Riverside Clinic Payroll", 286000, "paycheck", ["salary"], "income", b);
    add(d(20), "Riverside Clinic Payroll", 286000, "paycheck", ["salary"], "income", b);
    add(d(8), "City Power & Light", 9800 * season + rand() * 3000, "utilities", ["electric", "auto-pay"], "expense", a, { doc: "bill", due: isoDate(d(22)) });
    add(d(11), "Metro Water", 4200 + rand() * 1500, "utilities", ["water"], "expense", b, { doc: "bill" });
    add(d(12), "Fiberlink Internet", 7999, "internet", ["internet", "auto-pay"], "expense", a, { doc: "bill" });
    add(d(14), "Verizon", 12450, "internet", ["phone"], "expense", b, { doc: "bill" });
    add(d(3), "State Farm", 18900, "insurance", ["auto", "home"], "expense", a);
    add(d(18), "Honda Financial", 38900, "transport", ["car-payment"], "expense", a);
    add(d(6), "Netflix", 1549, "subscriptions", ["streaming"]);
    add(d(9), "Spotify Family", 1699, "subscriptions", ["music"]);
    add(d(22), "iCloud+", 999, "subscriptions", ["storage"]);
    add(d(2), "Little Acorns Daycare", 98000, "kids", ["daycare"], "expense", b);
    add(d(25), "Fidelity", 50000, "savings", ["college-fund"], "expense", a);
    for (let w = 0; w < 5; w++) {
      add(d(2 + w * 7), pick(["Trader Joe's", "Kroger", "Whole Foods"]), 9000 + rand() * 8000, "groceries", ["weekly-shop"]);
      if (rand() < 0.7) add(d(4 + w * 7), pick(["Shell", "Chevron", "Costco Gas"]), 4200 + rand() * 2200, "fuel", ["gas"]);
      if (rand() < 0.8) add(d(5 + w * 7), pick(["Chipotle", "Sweetgreen", "Luigi's Pizzeria", "Thai Basil", "Panera Bread"]), 2400 + rand() * 4500, "dining", rand() < 0.3 ? ["date-night"] : ["takeout"]);
      if (rand() < 0.6) add(d(6 + w * 7), "Starbucks", 600 + rand() * 900, "dining", ["coffee"]);
    }
    add(d(10), "Costco", 18000 + rand() * 12000, "groceries", ["costco", "bulk"]);
    add(d(13), "Target", 6000 + rand() * 9000, "household", ["target"]);
    if (rand() < 0.7) add(d(16), "Amazon", 3000 + rand() * 9000, "shopping", ["online"]);
    if (rand() < 0.5) add(d(19), pick(["Old Navy", "Kohl's", "Nike"]), 4000 + rand() * 8000, "clothing", ["kids-clothes"]);
    if (rand() < 0.5) add(d(21), "Home Depot", 3000 + rand() * 15000, "home", ["garden"]);
    if (rand() < 0.6) add(d(23), "CVS Pharmacy", 1500 + rand() * 4000, "health", ["prescription"]);
    if (rand() < 0.4) add(d(24), "AMC Theatres", 4800, "entertainment", ["family-night"]);
    if (rand() < 0.5) add(d(17), "Petco", 4500 + rand() * 2500, "pets", ["dog-food"]);
    if (rand() < 0.4) add(d(26), "Great Clips", 2800, "personal", ["haircut"]);
    if (mo === 4) add(d(12), "Delta Air Lines", 128000, "travel", ["vacation", "summer"]);
    if (mo === 4) add(d(14), "Airbnb", 96000, "travel", ["vacation", "summer"]);
    if (mo === 1) add(d(20), "Toys R Us", 15600, "gifts", ["birthday"]);
  }
  for (let i = 0; i < rows.length; i += 200) {
    const chunk = rows.slice(i, i + 200);
    const vals = chunk.map((_, j) => `(${Array.from({ length: 11 }, (_, k) => `$${j * 11 + k + 1}`).join(",")})`).join(",");
    await q(`INSERT INTO transactions (id, household_id, user_id, date, merchant, amount_cents, kind, category_id, tags, doc_type, due_date) VALUES ${vals}`, chunk.flat());
  }
  const budgets: Record<string, number> = { housing: 245000, utilities: 18000, internet: 21000, groceries: 85000, dining: 35000, transport: 40000, fuel: 22000, kids: 100000, shopping: 15000, household: 12000, subscriptions: 5000, entertainment: 8000 };
  for (const [k, v] of Object.entries(budgets)) await q(`UPDATE categories SET budget_cents = $2 WHERE id = $1`, [cat(k), v]);

  // Kids
  const lastWeek = isoDate(new Date(Date.now() - 6 * 86400000));
  const maya = newId(), leo = newId();
  await q(`INSERT INTO kids (id, household_id, name, emoji, color, allowance_cents, allowance_day, allowance_paid_through, sort)
           VALUES ($1,$3,'Maya','🦄','purple',500,6,$4,0), ($2,$3,'Leo','🦖','green',300,6,$4,1)`, [maya, leo, hid, lastWeek]);
  const entry = (kid: string, kind: string, title: string, emoji: string, sp: number, sv: number, gv: number, status = "approved") =>
    q(`INSERT INTO kid_entries (id, kid_id, kind, title, emoji, spend_cents, save_cents, give_cents, status) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [newId(), kid, kind, title, emoji, sp, sv, gv, status]);
  await entry(maya, "gift", "Birthday money from Grandma", "🎁", 1000, 1000, 500);
  await entry(maya, "chore", "Fed the dog", "🐶", 50, 40, 10);
  await entry(maya, "spend", "Stickers", "✨", -300, 0, 0);
  await entry(maya, "chore", "Made my bed", "🛏️", 25, 20, 5, "pending");
  await entry(leo, "gift", "Tooth fairy", "🦷", 100, 100, 0);
  await entry(leo, "chore", "Picked up toys", "🧸", 50, 40, 10);
  await entry(leo, "gift", "Found a quarter!", "🪙", 25, 0, 0, "pending");
  await q(`INSERT INTO kid_goals (id, kid_id, name, emoji, target_cents) VALUES ($1,$2,'Art Set','🎨',2500), ($3,$4,'Dino Lego','🦕',2000)`, [newId(), maya, newId(), leo]);
  for (const [kid, list] of [[maya, [["Make my bed", "🛏️", 25], ["Feed the dog", "🐶", 50], ["Set the table", "🍽️", 25]]], [leo, [["Pick up toys", "🧸", 50], ["Brush teeth", "🪥", 10]]]] as const) {
    for (const [n, e, r] of list) await q(`INSERT INTO chores (id, kid_id, name, emoji, reward_cents) VALUES ($1,$2,$3,$4,$5)`, [newId(), kid, n, e, r]);
  }

  await createSession(a, hid);
  return NextResponse.json({ ok: true, transactions: rows.length });
}
