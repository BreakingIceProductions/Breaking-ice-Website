import { requireSession } from "@/lib/session";
import { q } from "@/lib/db";
import { SettingsView } from "./SettingsView";

export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  const s = await requireSession();
  const devices = await q<{ id: string; device: string | null; created_at: string; last_used_at: string | null }>(
    `SELECT id, device, created_at::text, last_used_at::text FROM credentials WHERE user_id = $1 ORDER BY created_at`,
    [s.userId],
  );
  return <SettingsView devices={devices} />;
}
