import { requireSession } from "@/lib/session";
import { averageByCategory, getOverview } from "@/lib/data";
import { today as getToday } from "@/lib/today";
import { BudgetsView } from "./BudgetsView";

export const metadata = { title: "Budgets" };

export default async function BudgetsPage() {
  const s = await requireSession();
  const today = await getToday();
  const month = today.slice(0, 7);
  const [o, avgs] = await Promise.all([getOverview(s.householdId, month, today), averageByCategory(s.householdId, month)]);
  return <BudgetsView o={o} averages={Object.fromEntries(avgs.map((a) => [a.category_id, a.avg]))} />;
}
