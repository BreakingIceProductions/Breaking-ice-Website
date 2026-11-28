import { one } from "@/lib/db";
import { WelcomeView } from "@/app/welcome/WelcomeView";

export const dynamic = "force-dynamic";
export const metadata = { title: "Join" };

export default async function Join({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const invite = await one<{ code: string; name: string | null; user_id: string | null; household: string }>(
    `SELECT i.code, i.name, i.user_id, h.name AS household FROM invites i JOIN households h ON h.id = i.household_id
     WHERE i.code = $1 AND i.used_at IS NULL AND i.expires_at > now()`,
    [code.toUpperCase()],
  );
  if (!invite) {
    return (
      <main className="empty" style={{ minHeight: "100dvh", display: "grid", placeItems: "center" }}>
        <div><h3>This invite has expired</h3><p>Ask a family member to send a new one from Settings.</p></div>
      </main>
    );
  }
  return <WelcomeView mode="invite" invite={{ code: invite.code, name: invite.name, household: invite.household, existing: Boolean(invite.user_id) }} />;
}
