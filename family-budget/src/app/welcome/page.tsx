import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { householdExists } from "@/lib/household";
import { WelcomeView } from "./WelcomeView";

export const dynamic = "force-dynamic";
export const metadata = { title: "Welcome" };

export default async function Welcome() {
  if (await getSession()) redirect("/");
  return <WelcomeView mode={(await householdExists()) ? "signin" : "setup"} />;
}
