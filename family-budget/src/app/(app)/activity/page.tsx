import { requireSession } from "@/lib/session";
import { listTransactions } from "@/lib/data";
import { ActivityView } from "./ActivityView";

export const metadata = { title: "Activity" };

export default async function ActivityPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await requireSession();
  const sp = await searchParams;
  const txns = await listTransactions(s.householdId, {
    search: sp.q,
    categoryId: sp.cat,
    userId: sp.who,
    docType: sp.type,
    month: sp.m && /^\d{4}-\d{2}$/.test(sp.m) ? sp.m : undefined,
  });
  return <ActivityView txns={txns} filters={{ q: sp.q ?? "", cat: sp.cat, who: sp.who, type: sp.type, m: sp.m }} />;
}
