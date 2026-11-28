import { requireSession } from "@/lib/session";
import { listKids } from "@/lib/kids";
import { today } from "@/lib/today";
import { KidsView } from "./KidsView";

export const metadata = { title: "Kids" };

export default async function KidsPage() {
  const s = await requireSession();
  return <KidsView kids={await listKids(s.householdId, await today())} />;
}
