import { getSession } from "@/lib/session";
import { loadReceipt } from "@/lib/receipts";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const s = await getSession();
  if (!s) return new Response("Unauthorized", { status: 401 });
  const { id } = await ctx.params;
  const r = await loadReceipt(s.householdId, id);
  if (!r) return new Response("Not found", { status: 404 });
  return new Response(r.body, { headers: { "Content-Type": r.mime, "Cache-Control": "private, max-age=86400, immutable" } });
}
