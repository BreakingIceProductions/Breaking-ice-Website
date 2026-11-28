import { requireSession } from "@/lib/session";
import { getOverview, upcomingBills } from "@/lib/data";
import { today as getToday } from "@/lib/today";
import { SummaryView } from "./SummaryView";

export const metadata = { title: "Summary" };

export default async function SummaryPage({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  const s = await requireSession();
  const { m } = await searchParams;
  const today = await getToday();
  const month = m && /^\d{4}-\d{2}$/.test(m) && m <= today.slice(0, 7) ? m : today.slice(0, 7);
  const [overview, bills] = await Promise.all([getOverview(s.householdId, month, today), upcomingBills(s.householdId, today)]);
  return <SummaryView o={overview} bills={bills} today={today} />;
}
