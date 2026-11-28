import { notFound } from "next/navigation";
import { requireSession } from "@/lib/session";
import { getKid } from "@/lib/kids";
import { today } from "@/lib/today";
import { KidMode } from "./KidMode";

export const metadata = { title: "My Money" };

export default async function KidPage({ params }: { params: Promise<{ id: string }> }) {
  const s = await requireSession();
  const { id } = await params;
  const kid = await getKid(s.householdId, id, await today());
  if (!kid) notFound();
  return <KidMode kid={kid} />;
}
