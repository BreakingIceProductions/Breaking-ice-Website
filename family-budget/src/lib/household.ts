import "server-only";
import { q, one, newId } from "./db";
import { DEFAULT_CATEGORIES, type Category } from "./categories";

export async function householdExists() {
  const row = await one<{ n: number }>(`SELECT count(*)::int AS n FROM households`);
  return (row?.n ?? 0) > 0;
}

export async function createHousehold(name: string) {
  const id = newId();
  await q(`INSERT INTO households (id, name) VALUES ($1, $2)`, [id, name]);
  let sort = 0;
  for (const c of DEFAULT_CATEGORIES) {
    await q(
      `INSERT INTO categories (id, household_id, name, icon, color, kind, sort) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [`${id.slice(0, 8)}-${c.key}`, id, c.name, c.icon, c.color, c.kind, sort++],
    );
  }
  return id;
}

export async function getHousehold(id: string) {
  return one<{ id: string; name: string }>(`SELECT id, name FROM households WHERE id = $1`, [id]);
}

export async function getCategories(householdId: string): Promise<Category[]> {
  return q<Category>(
    `SELECT id, name, icon, color, kind, budget_cents, sort FROM categories
     WHERE household_id = $1 AND NOT archived ORDER BY kind DESC, sort`,
    [householdId],
  );
}

export async function getMembers(householdId: string) {
  return q<{ id: string; name: string; color: string; devices: number }>(
    `SELECT u.id, u.name, u.color, (SELECT count(*)::int FROM credentials c WHERE c.user_id = u.id) AS devices
     FROM users u WHERE u.household_id = $1 ORDER BY u.created_at`,
    [householdId],
  );
}
