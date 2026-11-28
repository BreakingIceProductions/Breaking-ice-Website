import { Suspense } from "react";
import { requireSession } from "@/lib/session";
import { getCategories, getHousehold, getMembers } from "@/lib/household";
import { allTags } from "@/lib/data";
import { one } from "@/lib/db";
import { AppDataProvider } from "@/components/AppData";
import { EditorProvider } from "@/components/Editor";
import { ToastProvider } from "@/components/Toast";
import { Sidebar, TabBar } from "@/components/Nav";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const s = await requireSession();
  const [household, members, categories, tags, pending] = await Promise.all([
    getHousehold(s.householdId),
    getMembers(s.householdId),
    getCategories(s.householdId),
    allTags(s.householdId),
    one<{ n: number }>(
      `SELECT count(*)::int AS n FROM kid_entries e JOIN kids k ON k.id = e.kid_id WHERE k.household_id = $1 AND e.status = 'pending'`,
      [s.householdId],
    ),
  ]);
  return (
    <AppDataProvider
      value={{
        household: household ?? { id: s.householdId, name: "Our Family" },
        me: { id: s.userId, name: s.name },
        members,
        categories,
        tags,
        pendingKids: pending?.n ?? 0,
      }}
    >
      <ToastProvider>
        <Suspense>
          <EditorProvider>
            <div className="shell">
              <Sidebar />
              <main className="main">{children}</main>
            </div>
            <TabBar />
          </EditorProvider>
        </Suspense>
      </ToastProvider>
    </AppDataProvider>
  );
}
