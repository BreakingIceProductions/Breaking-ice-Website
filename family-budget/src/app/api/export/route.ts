import { getSession } from "@/lib/session";
import { listTransactions } from "@/lib/data";

const cell = (v: unknown) => {
  const s = String(v ?? "");
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export async function GET() {
  const s = await getSession();
  if (!s) return new Response("Unauthorized", { status: 401 });
  const rows = await listTransactions(s.householdId, { limit: 2000 });
  const lines = [
    ["Date", "Merchant", "Amount", "Type", "Category", "Tags", "Notes", "Person", "Source"].join(","),
    ...rows.map((t) =>
      [t.date, t.merchant, ((t.kind === "income" ? 1 : -1) * t.amount_cents / 100).toFixed(2), t.kind, t.category_name, t.tags.join(" "), t.notes, t.user_name, t.source]
        .map(cell).join(","),
    ),
  ];
  return new Response(lines.join("\n"), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="family-budget-${new Date().toISOString().slice(0, 10)}.csv"` },
  });
}
